use super::config::ModelConfig;

use futures_util::StreamExt;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;
use tokio::io::AsyncWriteExt;


#[derive(Debug, thiserror::Error)]
pub enum DownloadError {
    #[error("model config has no hf_repo")]
    MissingRepo,
    #[error("model config has no gguf_file")]
    MissingFile,
    #[error("server returned HTTP {0}")]
    Http(u16),
    #[error("network error: {0}")]
    Network(#[from] reqwest::Error),
    #[error("io error at {}: {source}", path.display())]
    Io { path: PathBuf, source: std::io::Error },
    #[error("download truncated: got {got} of {expected} bytes")]
    Truncated { got: u64, expected: u64 },
}

fn io_err(path: &Path) -> impl FnOnce(std::io::Error) -> DownloadError + '_ {
    move |source| DownloadError::Io { path: path.to_path_buf(), source }
}

/// Parses the total size out of `Content-Range: bytes a-b/TOTAL`.
fn content_range_total(value: &str) -> Option<u64> {
    value.rsplit('/').next()?.trim().parse().ok()
}

/// Downloads the model's GGUF into `dest_dir`, resuming from `<file>.part`.
///
/// `on_progress(bytes, total)` counts include any resumed offset. On error the
/// `.part` file is kept and the final file name is never created.
pub async fn download(
    cfg: &ModelConfig,
    dest_dir: &Path,
    base_url: &str,
    on_progress: impl Fn(u64, Option<u64>) + Send,
) -> Result<PathBuf, DownloadError> {
    download_with_read_timeout(cfg, dest_dir, base_url, READ_TIMEOUT, on_progress).await
}

const CONNECT_TIMEOUT: Duration = Duration::from_secs(30);
/// A read that waits this long without a byte fails the download.
const READ_TIMEOUT: Duration = Duration::from_secs(60);

/// `download` with the stall limit as a parameter, so tests can shorten it.
pub(crate) async fn download_with_read_timeout(
    cfg: &ModelConfig,
    dest_dir: &Path,
    base_url: &str,
    read_timeout: Duration,
    on_progress: impl Fn(u64, Option<u64>) + Send,
) -> Result<PathBuf, DownloadError> {
    let repo = cfg.hf_repo.as_deref().ok_or(DownloadError::MissingRepo)?;
    let file = cfg.gguf_file.as_deref().ok_or(DownloadError::MissingFile)?;
    let url = format!("{}/{}/resolve/main/{}", base_url.trim_end_matches('/'), repo, file);

    tokio::fs::create_dir_all(dest_dir).await.map_err(io_err(dest_dir))?;
    let final_path = dest_dir.join(file);
    let part_path = dest_dir.join(format!("{file}.part"));

    let mut offset = match tokio::fs::metadata(&part_path).await {
        Ok(m) => m.len(),
        Err(_) => 0,
    };

    let client = reqwest::Client::builder()
        .connect_timeout(CONNECT_TIMEOUT)
        .read_timeout(read_timeout)
        .build()?;
    let mut resp = send(&client, &url, offset).await?;
    if resp.status().as_u16() == 416 && offset > 0 {
        // The .part is not a valid prefix of the remote file; start over.
        offset = 0;
        resp = send(&client, &url, 0).await?;
    }
    let status = resp.status();
    if !status.is_success() {
        return Err(DownloadError::Http(status.as_u16()));
    }

    let (mut written, total, mut out) = if status.as_u16() == 206 && offset > 0 {
        let total = resp
            .headers()
            .get(reqwest::header::CONTENT_RANGE)
            .and_then(|v| v.to_str().ok())
            .and_then(content_range_total)
            .or_else(|| resp.content_length().map(|l| l + offset));
        let f = tokio::fs::OpenOptions::new()
            .append(true)
            .open(&part_path)
            .await
            .map_err(io_err(&part_path))?;
        (offset, total, f)
    } else {
        // 200: server ignored Range (or nothing to resume) - restart from zero.
        let f = tokio::fs::File::create(&part_path).await.map_err(io_err(&part_path))?;
        (0, resp.content_length(), f)
    };

    on_progress(written, total);
    let mut stream = resp.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let chunk = match chunk {
            Ok(c) => c,
            Err(e) => {
                // Keep what arrived so the next attempt resumes from it.
                out.flush().await.map_err(io_err(&part_path))?;
                return Err(e.into());
            }
        };
        out.write_all(&chunk).await.map_err(io_err(&part_path))?;
        written += chunk.len() as u64;
        on_progress(written, total);
    }
    out.flush().await.map_err(io_err(&part_path))?;
    drop(out);

    if let Some(expected) = total
        && written != expected
    {
        return Err(DownloadError::Truncated { got: written, expected });
    }
    tokio::fs::rename(&part_path, &final_path).await.map_err(io_err(&final_path))?;
    Ok(final_path)
}

async fn send(client: &reqwest::Client, url: &str, offset: u64) -> Result<reqwest::Response, DownloadError> {
    let mut req = client.get(url);
    if offset > 0 {
        req = req.header(reqwest::header::RANGE, format!("bytes={offset}-"));
    }
    Ok(req.send().await?)
}

/// Ids of models being downloaded; at most one download per model.
#[derive(Debug, Default)]
pub struct Downloads {
    active: Mutex<HashSet<String>>,
}

#[derive(Debug)]
pub struct DownloadGuard<'a> {
    downloads: &'a Downloads,
    id: String,
}

impl Downloads {
    /// Marks `id` as downloading until the guard drops.
    pub fn begin(&self, id: &str) -> Result<DownloadGuard<'_>, String> {
        if !self.active.lock().unwrap().insert(id.to_string()) {
            return Err(format!("{id} is already downloading"));
        }
        Ok(DownloadGuard { downloads: self, id: id.to_string() })
    }
}

impl Drop for DownloadGuard<'_> {
    fn drop(&mut self) {
        self.downloads.active.lock().unwrap().remove(&self.id);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::config::Role;
    use std::sync::{Arc, Mutex};
    use wiremock::matchers::{header, method, path};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    #[test]
    fn one_download_per_model() {
        let d = Downloads::default();
        let first = d.begin("qwen").unwrap();
        assert!(d.begin("qwen").unwrap_err().contains("already downloading"));
        let other = d.begin("gemma").unwrap();
        drop(first);
        let again = d.begin("qwen").unwrap();
        drop((other, again));
    }

    fn cfg(repo: Option<&str>, file: Option<&str>) -> ModelConfig {
        ModelConfig {
            id: "m".into(),
            name: "M".into(),
            roles: vec![Role::Builder],
            hf_repo: repo.map(Into::into),
            gguf_file: file.map(Into::into),
            n_ctx: 4096,
            n_gpu_layers: 0,
            extra_args: vec![],
            jinja: true,
            endpoint_url: None,
            request_extra: None,
        }
    }

    fn content(n: usize) -> Vec<u8> {
        (0..n).map(|i| (i % 251) as u8).collect()
    }

    const P: &str = "/org/repo/resolve/main/model.gguf";

    #[tokio::test]
    async fn download_writes_part_then_renames() {
        let body = content(1_000_000);
        let server = MockServer::start().await;
        Mock::given(method("GET")).and(path(P))
            .respond_with(ResponseTemplate::new(200).set_body_bytes(body.clone()))
            .mount(&server).await;
        let tmp = tempfile::tempdir().unwrap();
        let dest = tmp.path().join("Mô hình").join("sub dir");
        let seen = Arc::new(Mutex::new(Vec::new()));
        let s2 = seen.clone();
        let out = download(&cfg(Some("org/repo"), Some("model.gguf")), &dest, &server.uri(),
            move |b, t| s2.lock().unwrap().push((b, t))).await.unwrap();
        assert_eq!(out, dest.join("model.gguf"));
        assert_eq!(std::fs::read(&out).unwrap(), body);
        assert!(!dest.join("model.gguf.part").exists());
        let seen = seen.lock().unwrap();
        assert!(!seen.is_empty());
        assert!(seen.windows(2).all(|w| w[0].0 <= w[1].0));
        assert_eq!(*seen.last().unwrap(), (1_000_000, Some(1_000_000)));
    }

    #[tokio::test]
    async fn download_resumes_from_part_with_range() {
        let body = content(1_000_000);
        let server = MockServer::start().await;
        Mock::given(method("GET")).and(path(P)).and(header("Range", "bytes=409600-"))
            .respond_with(ResponseTemplate::new(206)
                .insert_header("Content-Range", "bytes 409600-999999/1000000")
                .set_body_bytes(body[409_600..].to_vec()))
            .expect(1)
            .mount(&server).await;
        let tmp = tempfile::tempdir().unwrap();
        std::fs::write(tmp.path().join("model.gguf.part"), &body[..409_600]).unwrap();
        let seen = Arc::new(Mutex::new(Vec::new()));
        let s2 = seen.clone();
        let out = download(&cfg(Some("org/repo"), Some("model.gguf")), tmp.path(), &server.uri(),
            move |b, t| s2.lock().unwrap().push((b, t))).await.unwrap();
        assert_eq!(std::fs::read(&out).unwrap(), body);
        assert!(!tmp.path().join("model.gguf.part").exists());
        let seen = seen.lock().unwrap();
        assert!(seen[0].0 >= 409_600);
        assert_eq!(*seen.last().unwrap(), (1_000_000, Some(1_000_000)));
    }

    #[tokio::test]
    async fn download_restarts_when_server_ignores_range() {
        let body = content(100_000);
        let server = MockServer::start().await;
        Mock::given(method("GET")).and(path(P))
            .respond_with(ResponseTemplate::new(200).set_body_bytes(body.clone()))
            .mount(&server).await;
        let tmp = tempfile::tempdir().unwrap();
        std::fs::write(tmp.path().join("model.gguf.part"), vec![9u8; 5_000]).unwrap();
        let out = download(&cfg(Some("org/repo"), Some("model.gguf")), tmp.path(), &server.uri(), |_, _| {})
            .await.unwrap();
        assert_eq!(std::fs::read(&out).unwrap(), body);
    }

    #[tokio::test]
    async fn download_failure_keeps_part_and_never_creates_final_name() {
        let server = MockServer::start().await;
        Mock::given(method("GET")).and(path(P))
            .respond_with(ResponseTemplate::new(500)).mount(&server).await;
        let tmp = tempfile::tempdir().unwrap();
        std::fs::write(tmp.path().join("model.gguf.part"), b"abc").unwrap();
        let err = download(&cfg(Some("org/repo"), Some("model.gguf")), tmp.path(), &server.uri(), |_, _| {})
            .await.unwrap_err();
        assert!(matches!(err, DownloadError::Http(500)));
        assert_eq!(std::fs::read(tmp.path().join("model.gguf.part")).unwrap(), b"abc");
        assert!(!tmp.path().join("model.gguf").exists());
    }

    #[tokio::test]
    async fn download_truncated_body_keeps_part() {
        // Declares 1000 bytes of Content-Range total but delivers fewer via 206.
        let server = MockServer::start().await;
        Mock::given(method("GET")).and(path(P))
            .respond_with(ResponseTemplate::new(206)
                .insert_header("Content-Range", "bytes 10-999/1000")
                .set_body_bytes(vec![1u8; 500]))
            .mount(&server).await;
        let tmp = tempfile::tempdir().unwrap();
        std::fs::write(tmp.path().join("model.gguf.part"), vec![0u8; 10]).unwrap();
        let res = download(&cfg(Some("org/repo"), Some("model.gguf")), tmp.path(), &server.uri(), |_, _| {}).await;
        assert!(res.is_err());
        assert!(tmp.path().join("model.gguf.part").exists());
        assert!(!tmp.path().join("model.gguf").exists());
    }

    /// Sends headers and the first 100 of 1000 bytes, then goes silent while
    /// keeping the connection open until the returned sender is dropped.
    fn stalling_server() -> (String, std::sync::mpsc::Sender<()>) {
        use std::io::{Read, Write};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        let (tx, rx) = std::sync::mpsc::channel::<()>();
        std::thread::spawn(move || {
            let (mut s, _) = listener.accept().unwrap();
            let mut buf = [0u8; 4096];
            let _ = s.read(&mut buf);
            let _ = s.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 1000\r\n\r\n");
            let _ = s.write_all(&[7u8; 100]);
            let _ = s.flush();
            let _ = rx.recv_timeout(std::time::Duration::from_secs(60));
        });
        (url, tx)
    }

    #[tokio::test]
    async fn download_that_stalls_fails_keeps_part_and_frees_the_model() {
        let (url, _hold) = stalling_server();
        let tmp = tempfile::tempdir().unwrap();
        let downloads = Downloads::default();
        let model = cfg(Some("org/repo"), Some("model.gguf"));
        let result = {
            let _guard = downloads.begin("m").unwrap();
            let run = download_with_read_timeout(
                &model,
                tmp.path(),
                &url,
                Duration::from_millis(300),
                |_, _| {},
            );
            tokio::time::timeout(Duration::from_secs(10), run).await
        };
        let result = result.expect("a stalled download must fail, not hang");
        assert!(matches!(result, Err(DownloadError::Network(_))), "{result:?}");
        assert_eq!(std::fs::read(tmp.path().join("model.gguf.part")).unwrap(), vec![7u8; 100]);
        assert!(!tmp.path().join("model.gguf").exists());
        assert!(downloads.begin("m").is_ok(), "the download guard is released");
    }

    #[tokio::test]
    async fn download_errors_when_config_has_no_repo() {
        let tmp = tempfile::tempdir().unwrap();
        let e = download(&cfg(None, Some("model.gguf")), tmp.path(), "http://127.0.0.1:1", |_, _| {}).await.unwrap_err();
        assert!(matches!(e, DownloadError::MissingRepo));
        let e = download(&cfg(Some("org/repo"), None), tmp.path(), "http://127.0.0.1:1", |_, _| {}).await.unwrap_err();
        assert!(matches!(e, DownloadError::MissingFile));
    }
}
