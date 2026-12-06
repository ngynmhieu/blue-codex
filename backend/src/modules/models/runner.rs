//! Runs one `llama-server` at a time: the GPU has room for a single large model.

use crate::modules::models::config::ModelConfig;
use crate::modules::models::resolve::ModelLocation;
use std::collections::VecDeque;
use std::io::{BufRead, BufReader};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::{mpsc, Arc, Mutex};
use std::time::Duration;

#[derive(Debug, thiserror::Error)]
pub enum RunnerError {
    #[error("model {0} has no local file or endpoint")]
    Missing(String),
    #[error("could not start llama-server: {0}")]
    Spawn(String),
    #[error("llama-server exited: {0}")]
    Exited(String),
    #[error("llama-server was not ready after {}s{}", waited.as_secs(), tail_suffix(stderr))]
    HealthTimeout { waited: Duration, stderr: String },
    #[error("loading {0} was cancelled")]
    Cancelled(String),
}

/// What to show when the server died during load: its stderr, or failing
/// that its exit code (hex for NTSTATUS-like codes such as 0xC0000135).
fn exit_message(stderr: String, code: Option<i32>) -> String {
    if !stderr.is_empty() {
        return stderr;
    }
    match code {
        Some(c) if (c as u32) >= 0xC000_0000 => format!("no output, exit code 0x{:08X}", c as u32),
        Some(c) => format!("no output, exit code {c}"),
        None => "no output".into(),
    }
}

fn tail_suffix(stderr: &str) -> String {
    if stderr.is_empty() { String::new() } else { format!(": {stderr}") }
}

pub trait Spawner: Send + Sync {
    fn spawn(&self, args: Vec<String>) -> Result<Box<dyn ServerProcess>, RunnerError>;
}

/// A running server. `kill` and `stderr_tail` may block, so the runner calls
/// them on tokio's blocking pool, never on an async worker.
pub trait ServerProcess: Send {
    /// Kills the process and waits for it, so its VRAM is released, then
    /// collects its last stderr lines.
    fn kill(&mut self);
    fn has_exited(&mut self) -> bool;
    fn stderr_tail(&self) -> String;
    /// The exit code once the process has exited, if known.
    fn exit_code(&self) -> Option<i32>;
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Endpoint {
    pub base_url: String,
    pub model_id: String,
}

/// Production health timeout: a 27B model can take a while to load from disk.
pub const DEFAULT_HEALTH_TIMEOUT: Duration = Duration::from_secs(180);
const POLL_INTERVAL: Duration = Duration::from_millis(500);
const REQUEST_TIMEOUT: Duration = Duration::from_secs(2);

struct Running {
    endpoint: Endpoint,
    model_path: PathBuf,
    process: Box<dyn ServerProcess>,
}

/// Kills `process` on the blocking pool and returns its last stderr lines.
async fn kill_off_runtime(mut process: Box<dyn ServerProcess>) -> String {
    tokio::task::spawn_blocking(move || {
        process.kill();
        process.stderr_tail()
    })
    .await
    .unwrap_or_default()
}

/// How a start attempt ended, before the process is cleaned up.
enum Health {
    Ready,
    Exited,
    TimedOut,
    Cancelled,
}

/// Owns at most one `llama-server`. `ensure`/`stop` are serialised by `state`;
/// `current` mirrors the loaded model id so it can be read without awaiting.
pub struct ModelRunner {
    spawner: Arc<dyn Spawner>,
    health_timeout: Duration,
    http: reqwest::Client,
    state: tokio::sync::Mutex<Option<Running>>,
    current: std::sync::Mutex<Option<String>>,
    /// Bumped by every `stop`; a load started under an older value gives up.
    stops: std::sync::atomic::AtomicU64,
    stopped: tokio::sync::Notify,
}

impl ModelRunner {
    pub fn new(spawner: Arc<dyn Spawner>, health_timeout: Duration) -> Self {
        let http = reqwest::Client::builder()
            .no_proxy()
            .timeout(REQUEST_TIMEOUT)
            .build()
            .expect("reqwest client");
        Self {
            spawner,
            health_timeout,
            http,
            state: tokio::sync::Mutex::new(None),
            current: std::sync::Mutex::new(None),
            stops: std::sync::atomic::AtomicU64::new(0),
            stopped: tokio::sync::Notify::new(),
        }
    }

    /// Makes `cfg` the loaded model and returns where to reach it. A local file
    /// replaces any other running model; an endpoint stops the local one.
    ///
    /// A `stop` while the server is still loading kills it and makes this
    /// return `Cancelled`.
    pub async fn ensure(&self, cfg: &ModelConfig, loc: &ModelLocation) -> Result<Endpoint, RunnerError> {
        let mut state = self.state.lock().await;
        let stops_at_start = self.stops.load(std::sync::atomic::Ordering::SeqCst);
        let path = match loc {
            ModelLocation::Missing => return Err(RunnerError::Missing(cfg.id.clone())),
            ModelLocation::Endpoint(url) => {
                self.kill_locked(&mut state).await;
                let model_id = self.served_model(url).await.unwrap_or_else(|| cfg.id.clone());
                return Ok(Endpoint { base_url: url.clone(), model_id });
            }
            ModelLocation::File(path) => path,
        };

        if let Some(running) = state.as_mut()
            && running.endpoint.model_id == cfg.id
            && running.model_path == *path
            && !running.process.has_exited()
        {
            return Ok(running.endpoint.clone());
        }
        self.kill_locked(&mut state).await;

        let port = free_port()?;
        let mut args: Vec<String> = vec![
            "-m".into(),
            path.to_string_lossy().into_owned(),
            "--host".into(),
            "127.0.0.1".into(),
            "--port".into(),
            port.to_string(),
            "-c".into(),
            cfg.n_ctx.to_string(),
            "-ngl".into(),
            cfg.n_gpu_layers.to_string(),
        ];
        // This llama-server enables Jinja by default, so the off case must be explicit.
        args.push(if cfg.jinja { "--jinja" } else { "--no-jinja" }.into());
        args.extend(cfg.extra_args.iter().cloned());

        let mut process = self.spawner.spawn(args)?;
        let endpoint = Endpoint { base_url: format!("http://127.0.0.1:{port}"), model_id: cfg.id.clone() };
        let health = tokio::select! {
            h = self.wait_healthy(&endpoint.base_url, process.as_mut()) => h,
            _ = self.stop_requested(stops_at_start) => Health::Cancelled,
        };
        match health {
            Health::Ready => {}
            Health::Cancelled => {
                kill_off_runtime(process).await;
                return Err(RunnerError::Cancelled(cfg.id.clone()));
            }
            Health::Exited => {
                let code = process.exit_code();
                return Err(RunnerError::Exited(exit_message(kill_off_runtime(process).await, code)));
            }
            Health::TimedOut => {
                let stderr = kill_off_runtime(process).await;
                return Err(RunnerError::HealthTimeout { waited: self.health_timeout, stderr });
            }
        }
        *state = Some(Running { endpoint: endpoint.clone(), model_path: path.clone(), process });
        *self.current.lock().unwrap() = Some(cfg.id.clone());
        Ok(endpoint)
    }

    /// `stop`, but gives up after `limit` (the Job Object still frees the GPU
    /// when the app exits). Returns whether the stop finished in time.
    pub async fn stop_within(&self, limit: Duration) -> bool {
        tokio::time::timeout(limit, self.stop()).await.is_ok()
    }

    /// Kills the running server, or the one still loading, and waits for it.
    pub async fn stop(&self) {
        self.stops.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
        self.stopped.notify_waiters();
        let mut state = self.state.lock().await;
        self.kill_locked(&mut state).await;
    }

    /// Id of the model whose server is running, if any.
    pub fn current(&self) -> Option<String> {
        self.current.lock().unwrap().clone()
    }

    async fn kill_locked(&self, state: &mut Option<Running>) {
        *self.current.lock().unwrap() = None;
        if let Some(running) = state.take() {
            kill_off_runtime(running.process).await;
        }
    }

    /// Resolves once `stop` has been called since `stops_at_start`.
    async fn stop_requested(&self, stops_at_start: u64) {
        loop {
            let notified = self.stopped.notified();
            tokio::pin!(notified);
            notified.as_mut().enable();
            if self.stops.load(std::sync::atomic::Ordering::SeqCst) != stops_at_start {
                return;
            }
            notified.await;
        }
    }

    /// The model name a running server answers to: its only entry in
    /// `GET /v1/models`. `None` if the list cannot be read or has 0 or 2+ models.
    async fn served_model(&self, base_url: &str) -> Option<String> {
        let resp = self.http.get(format!("{base_url}/v1/models")).send().await.ok()?;
        let list: serde_json::Value = resp.error_for_status().ok()?.json().await.ok()?;
        match list["data"].as_array()?.as_slice() {
            [only] => only["id"].as_str().map(str::to_string),
            _ => None,
        }
    }

    async fn wait_healthy(&self, base_url: &str, process: &mut dyn ServerProcess) -> Health {
        let deadline = tokio::time::Instant::now() + self.health_timeout;
        let url = format!("{base_url}/health");
        loop {
            if process.has_exited() {
                return Health::Exited;
            }
            let now = tokio::time::Instant::now();
            if now >= deadline {
                break;
            }
            let request = self.http.get(&url).timeout(REQUEST_TIMEOUT.min(deadline - now)).send();
            if let Ok(resp) = request.await
                && resp.status() == reqwest::StatusCode::OK
            {
                return Health::Ready;
            }
            let now = tokio::time::Instant::now();
            if now >= deadline {
                break;
            }
            tokio::time::sleep(POLL_INTERVAL.min(deadline - now)).await;
        }
        if process.has_exited() { Health::Exited } else { Health::TimedOut }
    }
}

impl Drop for ModelRunner {
    fn drop(&mut self) {
        if let Some(mut running) = self.state.get_mut().take() {
            running.process.kill();
        }
    }
}

fn free_port() -> Result<u16, RunnerError> {
    let listener = std::net::TcpListener::bind(("127.0.0.1", 0))
        .map_err(|e| RunnerError::Spawn(format!("no free port: {e}")))?;
    listener
        .local_addr()
        .map(|a| a.port())
        .map_err(|e| RunnerError::Spawn(format!("no free port: {e}")))
}

/// A Windows Job Object whose processes are killed when its last handle
/// closes, including when Blue Codex itself crashes or is killed.
#[cfg(windows)]
pub(crate) struct KillOnCloseJob(windows_sys::Win32::Foundation::HANDLE);

// SAFETY: a job handle is a kernel object handle, usable from any thread.
#[cfg(windows)]
unsafe impl Send for KillOnCloseJob {}
#[cfg(windows)]
unsafe impl Sync for KillOnCloseJob {}

#[cfg(windows)]
impl KillOnCloseJob {
    pub(crate) fn new() -> std::io::Result<Self> {
        use windows_sys::Win32::System::JobObjects::{
            CreateJobObjectW, JobObjectExtendedLimitInformation, SetInformationJobObject,
            JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
        };
        // SAFETY: plain Win32 calls; the handle is owned by the returned value.
        unsafe {
            let handle = CreateJobObjectW(std::ptr::null(), std::ptr::null());
            if handle.is_null() {
                return Err(std::io::Error::last_os_error());
            }
            let job = Self(handle);
            let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
            info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            let ok = SetInformationJobObject(
                job.0,
                JobObjectExtendedLimitInformation,
                &info as *const _ as *const std::ffi::c_void,
                std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
            );
            if ok == 0 {
                return Err(std::io::Error::last_os_error());
            }
            Ok(job)
        }
    }

    pub(crate) fn assign(&self, child: &Child) -> std::io::Result<()> {
        use std::os::windows::io::AsRawHandle;
        use windows_sys::Win32::System::JobObjects::AssignProcessToJobObject;
        // SAFETY: both handles are valid for the duration of the call.
        let ok = unsafe { AssignProcessToJobObject(self.0, child.as_raw_handle()) };
        if ok == 0 { Err(std::io::Error::last_os_error()) } else { Ok(()) }
    }
}

#[cfg(windows)]
impl Drop for KillOnCloseJob {
    fn drop(&mut self) {
        // SAFETY: we own the handle and close it once.
        unsafe { windows_sys::Win32::Foundation::CloseHandle(self.0) };
    }
}

/// One job for the whole app, never closed: Windows closes it when Blue Codex
/// exits for any reason, which kills every `llama-server` in it.
#[cfg(windows)]
fn sidecar_job() -> Option<&'static KillOnCloseJob> {
    static JOB: std::sync::OnceLock<Option<KillOnCloseJob>> = std::sync::OnceLock::new();
    JOB.get_or_init(|| {
        KillOnCloseJob::new()
            .inspect_err(|e| eprintln!("blue-codex: no job object, llama-server may outlive a crash: {e}"))
            .ok()
    })
    .as_ref()
}

const STDERR_LINES: usize = 50;

/// Starts the bundled `llama-server` directly (no window on Windows), with the
/// DLL directory prepended to its `PATH`. Keeps the last 50 stderr lines.
pub struct SidecarSpawner {
    exe_path: PathBuf,
    dll_dir: PathBuf,
}

impl SidecarSpawner {
    pub fn new(exe_path: PathBuf, dll_dir: PathBuf) -> Self {
        Self { exe_path, dll_dir }
    }
}

impl Spawner for SidecarSpawner {
    fn spawn(&self, args: Vec<String>) -> Result<Box<dyn ServerProcess>, RunnerError> {
        let mut paths = vec![self.dll_dir.clone()];
        if let Some(existing) = std::env::var_os("PATH") {
            paths.extend(std::env::split_paths(&existing));
        }
        let path_var = std::env::join_paths(paths).map_err(|e| RunnerError::Spawn(e.to_string()))?;

        let mut cmd = Command::new(&self.exe_path);
        cmd.args(&args)
            .env("PATH", path_var)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::piped());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            cmd.creation_flags(CREATE_NO_WINDOW);
        }
        let mut child = cmd
            .spawn()
            .map_err(|e| RunnerError::Spawn(format!("{}: {e}", self.exe_path.display())))?;
        #[cfg(windows)]
        if let Some(job) = sidecar_job()
            && let Err(e) = job.assign(&child)
        {
            let _ = child.kill();
            let _ = child.wait();
            return Err(RunnerError::Spawn(format!("could not tie llama-server to Blue Codex: {e}")));
        }

        let tail = Arc::new(Mutex::new(VecDeque::with_capacity(STDERR_LINES)));
        let (done_tx, done_rx) = mpsc::channel();
        let stderr = child.stderr.take().expect("piped stderr");
        let ring = tail.clone();
        std::thread::spawn(move || {
            let mut reader = BufReader::new(stderr);
            let mut buf = Vec::new();
            while matches!(reader.read_until(b'\n', &mut buf), Ok(n) if n > 0) {
                let line = String::from_utf8_lossy(&buf).trim_end().to_string();
                buf.clear();
                let mut ring = ring.lock().unwrap();
                if ring.len() == STDERR_LINES {
                    ring.pop_front();
                }
                ring.push_back(line);
            }
            let _ = done_tx.send(());
        });
        Ok(Box::new(SidecarProcess { child, tail, reader_done: done_rx, status: None }))
    }
}

struct SidecarProcess {
    child: Child,
    tail: Arc<Mutex<VecDeque<String>>>,
    reader_done: mpsc::Receiver<()>,
    /// Set once the process has been reaped.
    status: Option<std::process::ExitStatus>,
}

impl SidecarProcess {
    /// Gives the stderr reader a moment to take the last lines after exit.
    /// Returns at once on later calls: the reader has hung up by then.
    fn drain_stderr(&self) {
        let _ = self.reader_done.recv_timeout(Duration::from_secs(1));
    }
}

impl ServerProcess for SidecarProcess {
    fn kill(&mut self) {
        if self.status.is_none() {
            let _ = self.child.kill();
            // A failed wait still counts as reaped: there is nothing left to wait for.
            self.status = Some(self.child.wait().unwrap_or_else(|_| std::process::ExitStatus::default()));
        }
        self.drain_stderr();
    }

    /// Never blocks: called from the health loop on the async runtime.
    fn has_exited(&mut self) -> bool {
        if self.status.is_some() {
            return true;
        }
        match self.child.try_wait() {
            Ok(Some(status)) => {
                self.status = Some(status);
                true
            }
            Ok(None) => false,
            Err(_) => true,
        }
    }

    fn exit_code(&self) -> Option<i32> {
        self.status.and_then(|s| s.code())
    }

    fn stderr_tail(&self) -> String {
        self.tail.lock().unwrap().iter().cloned().collect::<Vec<_>>().join("\n")
    }
}

impl Drop for SidecarProcess {
    fn drop(&mut self) {
        self.kill();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::modules::models::config::Role;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::path::PathBuf;
    use std::sync::Mutex;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::time::Instant;

    #[derive(Clone, Copy)]
    enum Behaviour {
        /// Serves `200 OK` on the `--port` from its args.
        Serve,
        /// Exits at once with stderr text.
        Exit(&'static str),
        /// Exits at once with this code and no stderr, like a missing DLL.
        Crash(i32),
        /// Stays alive but never answers.
        Hang,
    }

    type Log = Arc<Mutex<Vec<String>>>;

    struct FakeSpawner {
        behaviour: Behaviour,
        kill_delay: Duration,
        calls: Mutex<Vec<Vec<String>>>,
        log: Log,
    }

    impl FakeSpawner {
        fn new(behaviour: Behaviour) -> Arc<Self> {
            Self::with_kill_delay(behaviour, Duration::ZERO)
        }
        /// `kill` blocks the calling thread for `kill_delay`, like a real kill + wait.
        fn with_kill_delay(behaviour: Behaviour, kill_delay: Duration) -> Arc<Self> {
            Arc::new(Self { behaviour, kill_delay, calls: Mutex::new(vec![]), log: Arc::default() })
        }
        fn calls(&self) -> Vec<Vec<String>> {
            self.calls.lock().unwrap().clone()
        }
        fn log(&self) -> Vec<String> {
            self.log.lock().unwrap().clone()
        }
    }

    fn arg_after(args: &[String], flag: &str) -> String {
        let i = args.iter().position(|a| a == flag).expect(flag);
        args[i + 1].clone()
    }

    impl Spawner for FakeSpawner {
        fn spawn(&self, args: Vec<String>) -> Result<Box<dyn ServerProcess>, RunnerError> {
            let mut calls = self.calls.lock().unwrap();
            calls.push(args.clone());
            let n = calls.len();
            self.log.lock().unwrap().push(format!("spawn {n}"));
            let port: u16 = arg_after(&args, "--port").parse().unwrap();
            let server = match self.behaviour {
                Behaviour::Serve => Some(HealthServer::start(port)),
                _ => None,
            };
            Ok(Box::new(FakeProcess {
                n,
                exited: matches!(self.behaviour, Behaviour::Exit(_) | Behaviour::Crash(_)),
                code: match self.behaviour {
                    Behaviour::Crash(c) => Some(c),
                    _ => None,
                },
                stderr: match self.behaviour {
                    Behaviour::Exit(s) => s.to_string(),
                    _ => String::new(),
                },
                server,
                kill_delay: self.kill_delay,
                log: self.log.clone(),
            }))
        }
    }

    struct FakeProcess {
        n: usize,
        exited: bool,
        code: Option<i32>,
        stderr: String,
        server: Option<HealthServer>,
        kill_delay: Duration,
        log: Log,
    }

    impl ServerProcess for FakeProcess {
        fn kill(&mut self) {
            std::thread::sleep(self.kill_delay);
            self.log.lock().unwrap().push(format!("kill {}", self.n));
            self.exited = true;
            if let Some(s) = self.server.take() {
                s.stop();
            }
        }
        fn has_exited(&mut self) -> bool {
            self.exited
        }
        fn stderr_tail(&self) -> String {
            self.stderr.clone()
        }
        fn exit_code(&self) -> Option<i32> {
            self.code
        }
    }

    /// Minimal HTTP server answering every request with `200 OK`.
    struct HealthServer {
        stop: Arc<AtomicBool>,
        thread: std::thread::JoinHandle<()>,
    }

    impl HealthServer {
        fn start(port: u16) -> Self {
            let listener = TcpListener::bind(("127.0.0.1", port)).unwrap();
            listener.set_nonblocking(true).unwrap();
            let stop = Arc::new(AtomicBool::new(false));
            let flag = stop.clone();
            let thread = std::thread::spawn(move || {
                while !flag.load(Ordering::SeqCst) {
                    match listener.accept() {
                        Ok((mut s, _)) => {
                            s.set_nonblocking(false).unwrap();
                            let mut buf = [0u8; 1024];
                            let _ = s.read(&mut buf);
                            let _ = s.write_all(
                                b"HTTP/1.1 200 OK\r\nContent-Length: 15\r\nConnection: close\r\n\r\n{\"status\":\"ok\"}",
                            );
                        }
                        Err(_) => std::thread::sleep(Duration::from_millis(5)),
                    }
                }
            });
            Self { stop, thread }
        }
        fn stop(self) {
            self.stop.store(true, Ordering::SeqCst);
            self.thread.join().unwrap();
        }
    }

    fn cfg(id: &str) -> ModelConfig {
        ModelConfig {
            id: id.into(),
            name: id.into(),
            roles: vec![Role::Builder],
            hf_repo: None,
            gguf_file: None,
            n_ctx: 16384,
            n_gpu_layers: -1,
            extra_args: vec!["--flash-attn".into(), "on".into()],
            jinja: true,
            endpoint_url: None,
            request_extra: None,
        }
    }

    fn file(p: &str) -> ModelLocation {
        ModelLocation::File(PathBuf::from(p))
    }

    const LONG: Duration = Duration::from_secs(30);

    #[tokio::test]
    async fn ensure_starts_server_with_args_and_waits_for_health() {
        let sp = FakeSpawner::new(Behaviour::Serve);
        let runner = ModelRunner::new(sp.clone(), LONG);
        let path = r"C:\Mô hình\Qwen 27B.gguf";
        let ep = runner.ensure(&cfg("qwen3.8-27b"), &file(path)).await.unwrap();

        let calls = sp.calls();
        assert_eq!(calls.len(), 1);
        let args = &calls[0];
        let port = arg_after(args, "--port");
        let expected: Vec<String> = [
            "-m", path, "--host", "127.0.0.1", "--port", &port, "-c", "16384", "-ngl", "-1",
            "--jinja", "--flash-attn", "on",
        ]
        .iter()
        .map(|s| s.to_string())
        .collect();
        assert_eq!(args, &expected);
        assert!(port.parse::<u16>().unwrap() > 0);
        assert_eq!(
            ep,
            Endpoint { base_url: format!("http://127.0.0.1:{port}"), model_id: "qwen3.8-27b".into() }
        );
        assert_eq!(runner.current().as_deref(), Some("qwen3.8-27b"));
        runner.stop().await;
        assert_eq!(runner.current(), None);
        assert_eq!(sp.log(), vec!["spawn 1", "kill 1"]);
    }

    #[tokio::test]
    async fn ensure_omits_jinja_for_a_model_that_uses_a_built_in_template() {
        let sp = FakeSpawner::new(Behaviour::Serve);
        let runner = ModelRunner::new(sp.clone(), LONG);
        let gemma = ModelConfig {
            jinja: false,
            extra_args: vec!["--chat-template".into(), "gemma".into()],
            ..cfg("translategemma-12b")
        };
        runner.ensure(&gemma, &file(r"C:\m\gemma.gguf")).await.unwrap();
        runner.stop().await;

        let args = &sp.calls()[0];
        assert!(!args.iter().any(|a| a == "--jinja"), "{args:?}");
        assert_eq!(
            args[args.len() - 3..],
            ["--no-jinja".to_string(), "--chat-template".to_string(), "gemma".to_string()]
        );
    }

    #[tokio::test]
    async fn ensure_same_model_twice_reuses_process() {
        let sp = FakeSpawner::new(Behaviour::Serve);
        let runner = ModelRunner::new(sp.clone(), LONG);
        let a = runner.ensure(&cfg("a"), &file("a.gguf")).await.unwrap();
        let b = runner.ensure(&cfg("a"), &file("a.gguf")).await.unwrap();
        assert_eq!(a, b);
        assert_eq!(sp.calls().len(), 1);
        runner.stop().await;
    }

    #[tokio::test]
    async fn ensure_same_model_with_other_file_restarts() {
        let sp = FakeSpawner::new(Behaviour::Serve);
        let runner = ModelRunner::new(sp.clone(), LONG);
        runner.ensure(&cfg("a"), &file("a.gguf")).await.unwrap();
        runner.ensure(&cfg("a"), &file("other/a.gguf")).await.unwrap();
        let calls = sp.calls();
        assert_eq!(calls.len(), 2);
        assert_eq!(arg_after(&calls[1], "-m"), "other/a.gguf");
        assert_eq!(sp.log(), vec!["spawn 1", "kill 1", "spawn 2"]);
        runner.stop().await;
    }

    /// Counts 10 ms ticks of another task on the same single-threaded runtime
    /// while `work` runs: a blocking kill would starve it.
    async fn ticks_during(work: impl std::future::Future<Output = ()>) -> u32 {
        let ticks = Arc::new(std::sync::atomic::AtomicU32::new(0));
        let counter = ticks.clone();
        let ticker = tokio::spawn(async move {
            loop {
                tokio::time::sleep(Duration::from_millis(10)).await;
                counter.fetch_add(1, Ordering::SeqCst);
            }
        });
        tokio::time::sleep(Duration::from_millis(1)).await;
        let before = ticks.load(Ordering::SeqCst);
        work.await;
        let n = ticks.load(Ordering::SeqCst) - before;
        ticker.abort();
        n
    }

    #[tokio::test]
    async fn stop_and_replace_do_not_block_the_runtime() {
        let sp = FakeSpawner::with_kill_delay(Behaviour::Serve, Duration::from_millis(400));
        let runner = ModelRunner::new(sp.clone(), LONG);
        runner.ensure(&cfg("a"), &file("a.gguf")).await.unwrap();
        let n = ticks_during(async { runner.ensure(&cfg("b"), &file("b.gguf")).await.map(|_| ()).unwrap() }).await;
        assert!(n >= 10, "runtime starved while replacing: {n} ticks");
        let n = ticks_during(runner.stop()).await;
        assert!(n >= 10, "runtime starved while stopping: {n} ticks");
        assert_eq!(sp.log(), vec!["spawn 1", "kill 1", "spawn 2", "kill 2"]);
    }

    #[tokio::test]
    async fn ensure_other_model_kills_previous_first() {
        let sp = FakeSpawner::new(Behaviour::Serve);
        let runner = ModelRunner::new(sp.clone(), LONG);
        runner.ensure(&cfg("a"), &file("a.gguf")).await.unwrap();
        let ep = runner.ensure(&cfg("b"), &file("b.gguf")).await.unwrap();
        assert_eq!(ep.model_id, "b");
        assert_eq!(runner.current().as_deref(), Some("b"));
        assert_eq!(sp.log(), vec!["spawn 1", "kill 1", "spawn 2"]);
        runner.stop().await;
        assert_eq!(sp.log(), vec!["spawn 1", "kill 1", "spawn 2", "kill 2"]);
    }

    #[tokio::test]
    async fn ensure_reports_stderr_when_process_exits() {
        let sp = FakeSpawner::new(Behaviour::Exit("CUDA error: out of memory"));
        let runner = ModelRunner::new(sp.clone(), LONG);
        let started = Instant::now();
        let err = runner.ensure(&cfg("a"), &file("a.gguf")).await.unwrap_err();
        assert!(started.elapsed() < Duration::from_secs(5));
        match err {
            RunnerError::Exited(msg) => assert!(msg.contains("CUDA error: out of memory"), "{msg}"),
            e => panic!("unexpected {e:?}"),
        }
        assert_eq!(runner.current(), None);
    }

    #[tokio::test]
    async fn exit_without_stderr_reports_the_exit_code() {
        // STATUS_DLL_NOT_FOUND, as Windows reports it.
        let sp = FakeSpawner::new(Behaviour::Crash(0xC000_0135_u32 as i32));
        let err = ModelRunner::new(sp, LONG).ensure(&cfg("a"), &file("a.gguf")).await.unwrap_err();
        assert_eq!(err.to_string(), "llama-server exited: no output, exit code 0xC0000135");

        let sp = FakeSpawner::new(Behaviour::Crash(1));
        let err = ModelRunner::new(sp, LONG).ensure(&cfg("a"), &file("a.gguf")).await.unwrap_err();
        assert_eq!(err.to_string(), "llama-server exited: no output, exit code 1");
    }

    #[tokio::test]
    async fn ensure_times_out() {
        let sp = FakeSpawner::new(Behaviour::Hang);
        let timeout = Duration::from_millis(300);
        let runner = ModelRunner::new(sp.clone(), timeout);
        let started = Instant::now();
        let err = runner.ensure(&cfg("a"), &file("a.gguf")).await.unwrap_err();
        let elapsed = started.elapsed();
        assert!(matches!(err, RunnerError::HealthTimeout { .. }), "{err:?}");
        assert!(elapsed >= timeout, "{elapsed:?}");
        assert!(elapsed < Duration::from_secs(5), "{elapsed:?}");
        assert_eq!(sp.log(), vec!["spawn 1", "kill 1"]);
        assert_eq!(runner.current(), None);
    }

    async fn models_server(ids: &[&str]) -> wiremock::MockServer {
        use wiremock::matchers::{method, path};
        let server = wiremock::MockServer::start().await;
        let data: Vec<_> = ids.iter().map(|id| serde_json::json!({ "id": id, "object": "model" })).collect();
        wiremock::Mock::given(method("GET"))
            .and(path("/v1/models"))
            .respond_with(wiremock::ResponseTemplate::new(200).set_body_json(serde_json::json!({ "object": "list", "data": data })))
            .mount(&server)
            .await;
        server
    }

    #[tokio::test]
    async fn endpoint_location_needs_no_process() {
        let sp = FakeSpawner::new(Behaviour::Serve);
        let runner = ModelRunner::new(sp.clone(), LONG);
        // Port 1 is never listening: the model list cannot be read, so the config id is sent.
        let loc = ModelLocation::Endpoint("http://127.0.0.1:1".into());
        let ep = runner.ensure(&cfg("remote"), &loc).await.unwrap();
        assert_eq!(ep, Endpoint { base_url: "http://127.0.0.1:1".into(), model_id: "remote".into() });
        assert!(sp.calls().is_empty());
    }

    #[tokio::test]
    async fn endpoint_uses_the_served_model_name_when_there_is_exactly_one() {
        let runner = ModelRunner::new(FakeSpawner::new(Behaviour::Serve), LONG);
        let one = models_server(&["Qwen3.8-27B-UD-Q3_K_XL.gguf"]).await;
        let ep = runner.ensure(&cfg("qwen3.8-27b"), &ModelLocation::Endpoint(one.uri())).await.unwrap();
        assert_eq!(ep, Endpoint { base_url: one.uri(), model_id: "Qwen3.8-27B-UD-Q3_K_XL.gguf".into() });

        let two = models_server(&["a", "b"]).await;
        let ep = runner.ensure(&cfg("qwen3.8-27b"), &ModelLocation::Endpoint(two.uri())).await.unwrap();
        assert_eq!(ep.model_id, "qwen3.8-27b", "several models: fall back to the config id");

        let none = models_server(&[]).await;
        let ep = runner.ensure(&cfg("qwen3.8-27b"), &ModelLocation::Endpoint(none.uri())).await.unwrap();
        assert_eq!(ep.model_id, "qwen3.8-27b");
    }

    #[tokio::test]
    async fn endpoint_location_stops_local_process() {
        let sp = FakeSpawner::new(Behaviour::Serve);
        let runner = ModelRunner::new(sp.clone(), LONG);
        runner.ensure(&cfg("a"), &file("a.gguf")).await.unwrap();
        let loc = ModelLocation::Endpoint("http://127.0.0.1:1234".into());
        runner.ensure(&cfg("remote"), &loc).await.unwrap();
        assert_eq!(sp.log(), vec!["spawn 1", "kill 1"]);
        assert_eq!(runner.current(), None);
    }

    #[tokio::test]
    async fn missing_location_is_an_error() {
        let sp = FakeSpawner::new(Behaviour::Serve);
        let runner = ModelRunner::new(sp.clone(), LONG);
        let err = runner.ensure(&cfg("a"), &ModelLocation::Missing).await.unwrap_err();
        assert!(matches!(err, RunnerError::Missing(ref id) if id == "a"), "{err:?}");
        assert!(sp.calls().is_empty());
    }

    #[tokio::test]
    async fn stop_cancels_a_pending_load() {
        let sp = FakeSpawner::new(Behaviour::Hang);
        let runner = Arc::new(ModelRunner::new(sp.clone(), Duration::from_secs(180)));
        let loading = {
            let runner = runner.clone();
            tokio::spawn(async move { runner.ensure(&cfg("a"), &file("a.gguf")).await })
        };
        tokio::time::sleep(Duration::from_millis(100)).await;
        assert_eq!(sp.log(), vec!["spawn 1"]);

        let started = Instant::now();
        tokio::time::timeout(Duration::from_secs(5), runner.stop()).await.expect("stop hung behind ensure");
        assert!(started.elapsed() < Duration::from_secs(1), "{:?}", started.elapsed());

        let err = tokio::time::timeout(Duration::from_secs(5), loading).await.unwrap().unwrap().unwrap_err();
        assert!(matches!(err, RunnerError::Cancelled(ref id) if id == "a"), "{err:?}");
        assert_eq!(sp.log(), vec!["spawn 1", "kill 1"]);
        assert_eq!(runner.current(), None);
    }

    #[tokio::test]
    async fn stop_after_a_cancelled_load_does_not_cancel_the_next_one() {
        let sp = FakeSpawner::new(Behaviour::Serve);
        let runner = ModelRunner::new(sp.clone(), LONG);
        runner.stop().await;
        runner.ensure(&cfg("a"), &file("a.gguf")).await.unwrap();
        assert_eq!(runner.current().as_deref(), Some("a"));
        runner.stop().await;
    }

    #[tokio::test]
    async fn stop_within_gives_up_after_the_limit() {
        let sp = FakeSpawner::with_kill_delay(Behaviour::Serve, Duration::from_secs(2));
        let runner = ModelRunner::new(sp.clone(), LONG);
        runner.ensure(&cfg("a"), &file("a.gguf")).await.unwrap();
        let started = Instant::now();
        assert!(!runner.stop_within(Duration::from_millis(100)).await);
        assert!(started.elapsed() < Duration::from_secs(1), "{:?}", started.elapsed());

        let fast = ModelRunner::new(FakeSpawner::new(Behaviour::Serve), LONG);
        fast.ensure(&cfg("a"), &file("a.gguf")).await.unwrap();
        assert!(fast.stop_within(Duration::from_secs(3)).await);
        assert_eq!(fast.current(), None);
    }

    #[tokio::test]
    async fn drop_kills_running_process() {
        let sp = FakeSpawner::new(Behaviour::Serve);
        let runner = ModelRunner::new(sp.clone(), LONG);
        runner.ensure(&cfg("a"), &file("a.gguf")).await.unwrap();
        drop(runner);
        assert_eq!(sp.log(), vec!["spawn 1", "kill 1"]);
    }

    /// Closing the job kills the processes in it: what happens to llama-server
    /// when Blue Codex dies without running its exit hook.
    #[cfg(windows)]
    #[test]
    fn closing_the_job_kills_its_child() {
        let mut child = Command::new("ping")
            .args(["-n", "30", "127.0.0.1"])
            .stdout(Stdio::null())
            .spawn()
            .unwrap();
        let job = KillOnCloseJob::new().unwrap();
        job.assign(&child).unwrap();
        assert!(child.try_wait().unwrap().is_none());
        let started = Instant::now();
        drop(job);
        while child.try_wait().unwrap().is_none() {
            assert!(started.elapsed() < Duration::from_secs(5), "child survived the job");
            std::thread::sleep(Duration::from_millis(20));
        }
    }

    fn vram_used() -> String {
        std::process::Command::new("nvidia-smi")
            .args(["--query-gpu=memory.used", "--format=csv,noheader"])
            .output()
            .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
            .unwrap_or_else(|e| format!("nvidia-smi failed: {e}"))
    }

    /// Loads Qwen on the real GPU with the fetched binaries:
    /// `cargo test --manifest-path backend/Cargo.toml real_qwen_starts -- --ignored --nocapture`
    #[tokio::test]
    #[ignore]
    async fn real_qwen_starts() {
        let manifest = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
        let bin = manifest.join("binaries");
        let configs = crate::modules::models::load_configs(&manifest.join("..").join("models")).unwrap();
        let qwen = configs.into_iter().find(|c| c.id == "qwen3.8-27b").unwrap();
        let paths = crate::modules::models::SearchPaths::from_env(std::env::temp_dir().join("blue-codex-none"));
        let loc = crate::modules::models::resolve(&qwen, &crate::modules::settings::Settings::default(), &paths);
        println!("location: {loc:?}");
        println!("VRAM before: {}", vram_used());

        let spawner = SidecarSpawner::new(bin.join("llama-server-x86_64-pc-windows-msvc.exe"), bin);
        let runner = ModelRunner::new(Arc::new(spawner), DEFAULT_HEALTH_TIMEOUT);
        let started = Instant::now();
        let ep = runner.ensure(&qwen, &loc).await.unwrap_or_else(|e| panic!("{e}"));
        println!("healthy in {:.1}s at {}", started.elapsed().as_secs_f64(), ep.base_url);
        println!("VRAM loaded: {}", vram_used());
        assert_eq!(runner.current().as_deref(), Some("qwen3.8-27b"));

        let stopping = Instant::now();
        runner.stop().await;
        println!("stopped in {:.1}s", stopping.elapsed().as_secs_f64());
        println!("VRAM after stop: {}", vram_used());
        assert_eq!(runner.current(), None);
    }

    /// Loads Qwen from a path with spaces and Vietnamese characters. Needs a
    /// hard link to the Qwen GGUF at `%TEMP%\bc-path-test\Mô hình\Qwen 27B.gguf`
    /// (`mklink /H`, same volume, no extra disk):
    /// `cargo test --manifest-path backend/Cargo.toml real_unicode_path_starts -- --ignored --nocapture`
    #[tokio::test]
    #[ignore]
    async fn real_unicode_path_starts() {
        let manifest = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
        let bin = manifest.join("binaries");
        let configs = crate::modules::models::load_configs(&manifest.join("..").join("models")).unwrap();
        let qwen = configs.into_iter().find(|c| c.id == "qwen3.8-27b").unwrap();
        let path = std::env::temp_dir().join("bc-path-test").join("Mô hình").join("Qwen 27B.gguf");
        assert!(path.is_file(), "create the hard link first: {}", path.display());

        let spawner = SidecarSpawner::new(bin.join("llama-server-x86_64-pc-windows-msvc.exe"), bin);
        let runner = ModelRunner::new(Arc::new(spawner), DEFAULT_HEALTH_TIMEOUT);
        let started = Instant::now();
        let result = runner.ensure(&qwen, &ModelLocation::File(path.clone())).await;
        println!("{} -> {:?} in {:.1}s", path.display(), result, started.elapsed().as_secs_f64());
        assert_eq!(runner.current().as_deref(), if result.is_ok() { Some("qwen3.8-27b") } else { None });
        runner.stop().await;
        assert_eq!(runner.current(), None);
        result.unwrap_or_else(|e| panic!("{e}"));
    }
}
