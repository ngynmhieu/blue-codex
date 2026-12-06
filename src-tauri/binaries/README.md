# llama-server sidecar

Blue Codex runs models with llama.cpp's `llama-server`. The binaries are not in
git (see `.gitignore`); fetch them before `cargo build` / `npm run tauri dev`:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/fetch-llama-server.ps1
```

| Pin | Value |
| --- | --- |
| llama.cpp tag | `b13026` (`--version`: build 13026, commit 4f96610ea) |
| Assets | `llama-b13026-bin-win-cuda-13.5-x64.zip`, `cudart-llama-bin-win-cuda-13.5-x64.zip` |
| Source | https://github.com/ggml-org/llama.cpp/releases/download/b13026/ |
| CUDA build | **13.5** — verified on an RTX 5060 Ti 16 GB (driver reports CUDA 13.3): Qwen3.8 27B UD-Q3_K_XL loads fully on GPU |

If the CUDA 13.5 build cannot initialise CUDA on another machine, fall back to
the CUDA 12.4 build: `scripts/fetch-llama-server.ps1 -Cuda 12.4 -Force`.

The script is idempotent: it skips the download when `llama-server.version`
already names the requested tag and CUDA build. It installs:

- `llama-server-x86_64-pc-windows-msvc.exe` — the Tauri `externalBin` sidecar
  (bundled as `llama-server.exe` next to the app exe);
- every `.dll` from both zips — bundled next to the app exe through
  `bundle.resources` (`"binaries/*.dll": "./"`). `SidecarSpawner` also prepends
  the DLL directory to the child's `PATH`, so dev runs work from this folder.
