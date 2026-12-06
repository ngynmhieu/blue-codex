//! Runs one `llama-server` at a time: the GPU has room for a single large model.

use crate::models::config::ModelConfig;
use crate::models::resolve::ModelLocation;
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
}

fn tail_suffix(stderr: &str) -> String {
    if stderr.is_empty() { String::new() } else { format!(": {stderr}") }
}

pub trait Spawner: Send + Sync {
    fn spawn(&self, args: Vec<String>) -> Result<Box<dyn ServerProcess>, RunnerError>;
}

pub trait ServerProcess: Send {
    /// Kills the process and waits for it, so its VRAM is released.
    fn kill(&mut self);
    fn has_exited(&mut self) -> bool;
    fn stderr_tail(&self) -> String;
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
    process: Box<dyn ServerProcess>,
}

/// Owns at most one `llama-server`. `ensure`/`stop` are serialised by `state`;
/// `current` mirrors the loaded model id so it can be read without awaiting.
pub struct ModelRunner {
    spawner: Arc<dyn Spawner>,
    health_timeout: Duration,
    http: reqwest::Client,
    state: tokio::sync::Mutex<Option<Running>>,
    current: std::sync::Mutex<Option<String>>,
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
        }
    }

    /// Makes `cfg` the loaded model and returns where to reach it. A local file
    /// replaces any other running model; an endpoint stops the local one.
    pub async fn ensure(&self, cfg: &ModelConfig, loc: &ModelLocation) -> Result<Endpoint, RunnerError> {
        let mut state = self.state.lock().await;
        let path = match loc {
            ModelLocation::Missing => return Err(RunnerError::Missing(cfg.id.clone())),
            ModelLocation::Endpoint(url) => {
                self.kill_locked(&mut state);
                return Ok(Endpoint { base_url: url.clone(), model_id: cfg.id.clone() });
            }
            ModelLocation::File(path) => path,
        };

        if let Some(running) = state.as_mut()
            && running.endpoint.model_id == cfg.id
            && !running.process.has_exited()
        {
            return Ok(running.endpoint.clone());
        }
        self.kill_locked(&mut state);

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
            "--jinja".into(),
        ];
        args.extend(cfg.extra_args.iter().cloned());

        let mut process = self.spawner.spawn(args)?;
        let endpoint = Endpoint { base_url: format!("http://127.0.0.1:{port}"), model_id: cfg.id.clone() };
        if let Err(e) = self.wait_healthy(&endpoint.base_url, process.as_mut()).await {
            process.kill();
            return Err(e);
        }
        *state = Some(Running { endpoint: endpoint.clone(), process });
        *self.current.lock().unwrap() = Some(cfg.id.clone());
        Ok(endpoint)
    }

    /// Kills the running server, if any, and waits for it to exit.
    pub async fn stop(&self) {
        let mut state = self.state.lock().await;
        self.kill_locked(&mut state);
    }

    /// Id of the model whose server is running, if any.
    pub fn current(&self) -> Option<String> {
        self.current.lock().unwrap().clone()
    }

    fn kill_locked(&self, state: &mut Option<Running>) {
        if let Some(mut running) = state.take() {
            running.process.kill();
        }
        *self.current.lock().unwrap() = None;
    }

    async fn wait_healthy(&self, base_url: &str, process: &mut dyn ServerProcess) -> Result<(), RunnerError> {
        let deadline = tokio::time::Instant::now() + self.health_timeout;
        let url = format!("{base_url}/health");
        loop {
            if process.has_exited() {
                return Err(RunnerError::Exited(process.stderr_tail()));
            }
            let now = tokio::time::Instant::now();
            if now >= deadline {
                break;
            }
            let request = self.http.get(&url).timeout(REQUEST_TIMEOUT.min(deadline - now)).send();
            if let Ok(resp) = request.await
                && resp.status() == reqwest::StatusCode::OK
            {
                return Ok(());
            }
            let now = tokio::time::Instant::now();
            if now >= deadline {
                break;
            }
            tokio::time::sleep(POLL_INTERVAL.min(deadline - now)).await;
        }
        if process.has_exited() {
            return Err(RunnerError::Exited(process.stderr_tail()));
        }
        Err(RunnerError::HealthTimeout { waited: self.health_timeout, stderr: process.stderr_tail() })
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
        Ok(Box::new(SidecarProcess { child, tail, reader_done: done_rx, reaped: false }))
    }
}

struct SidecarProcess {
    child: Child,
    tail: Arc<Mutex<VecDeque<String>>>,
    reader_done: mpsc::Receiver<()>,
    reaped: bool,
}

impl SidecarProcess {
    /// Gives the stderr reader a moment to take the last lines after exit.
    fn drain_stderr(&self) {
        let _ = self.reader_done.recv_timeout(Duration::from_secs(1));
    }
}

impl ServerProcess for SidecarProcess {
    fn kill(&mut self) {
        if self.reaped {
            return;
        }
        let _ = self.child.kill();
        let _ = self.child.wait();
        self.reaped = true;
    }

    fn has_exited(&mut self) -> bool {
        if self.reaped {
            return true;
        }
        match self.child.try_wait() {
            Ok(Some(_)) => {
                self.reaped = true;
                self.drain_stderr();
                true
            }
            Ok(None) => false,
            Err(_) => true,
        }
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
    use crate::models::config::Role;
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
        /// Stays alive but never answers.
        Hang,
    }

    type Log = Arc<Mutex<Vec<String>>>;

    struct FakeSpawner {
        behaviour: Behaviour,
        calls: Mutex<Vec<Vec<String>>>,
        log: Log,
    }

    impl FakeSpawner {
        fn new(behaviour: Behaviour) -> Arc<Self> {
            Arc::new(Self { behaviour, calls: Mutex::new(vec![]), log: Arc::default() })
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
                exited: matches!(self.behaviour, Behaviour::Exit(_)),
                stderr: match self.behaviour {
                    Behaviour::Exit(s) => s.to_string(),
                    _ => String::new(),
                },
                server,
                log: self.log.clone(),
            }))
        }
    }

    struct FakeProcess {
        n: usize,
        exited: bool,
        stderr: String,
        server: Option<HealthServer>,
        log: Log,
    }

    impl ServerProcess for FakeProcess {
        fn kill(&mut self) {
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

    #[tokio::test]
    async fn endpoint_location_needs_no_process() {
        let sp = FakeSpawner::new(Behaviour::Serve);
        let runner = ModelRunner::new(sp.clone(), LONG);
        let loc = ModelLocation::Endpoint("http://192.168.1.5:8080".into());
        let ep = runner.ensure(&cfg("remote"), &loc).await.unwrap();
        assert_eq!(
            ep,
            Endpoint { base_url: "http://192.168.1.5:8080".into(), model_id: "remote".into() }
        );
        assert!(sp.calls().is_empty());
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
    async fn drop_kills_running_process() {
        let sp = FakeSpawner::new(Behaviour::Serve);
        let runner = ModelRunner::new(sp.clone(), LONG);
        runner.ensure(&cfg("a"), &file("a.gguf")).await.unwrap();
        drop(runner);
        assert_eq!(sp.log(), vec!["spawn 1", "kill 1"]);
    }

    fn vram_used() -> String {
        std::process::Command::new("nvidia-smi")
            .args(["--query-gpu=memory.used", "--format=csv,noheader"])
            .output()
            .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
            .unwrap_or_else(|e| format!("nvidia-smi failed: {e}"))
    }

    /// Loads Qwen on the real GPU with the fetched binaries:
    /// `cargo test --manifest-path src-tauri/Cargo.toml real_qwen_starts -- --ignored --nocapture`
    #[tokio::test]
    #[ignore]
    async fn real_qwen_starts() {
        let manifest = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
        let bin = manifest.join("binaries");
        let configs = crate::models::load_configs(&manifest.join("..").join("models")).unwrap();
        let qwen = configs.into_iter().find(|c| c.id == "qwen3.8-27b").unwrap();
        let paths = crate::models::SearchPaths::from_env(std::env::temp_dir().join("blue-codex-none"));
        let loc = crate::models::resolve(&qwen, &crate::settings::Settings::default(), &paths);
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
}
