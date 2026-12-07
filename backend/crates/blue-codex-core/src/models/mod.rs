//! Model configs, where model files are found, downloading them, and the
//! llama-server runner that owns the GPU.

pub mod config;
pub mod download;
pub mod resolve;
pub mod runner;
pub mod status;

pub use config::{load_configs, ConfigError, ModelConfig, Role};
pub use download::{download, DownloadError, DownloadGuard, Downloads};
pub use resolve::{normalize_endpoint, resolve, ModelLocation, SearchPaths};
pub use runner::{Endpoint, ModelRunner, RunnerError, ServerProcess, SidecarSpawner, Spawner, DEFAULT_HEALTH_TIMEOUT};
pub use status::{model_statuses, LocationKind, ModelStatus};
