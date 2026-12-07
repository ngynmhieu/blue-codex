<#
.SYNOPSIS
  Downloads the pinned llama.cpp Windows CUDA build and installs llama-server
  as the Tauri sidecar in backend/crates/blue-codex-app/binaries (exe + all DLLs).

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts/fetch-llama-server.ps1
  powershell -ExecutionPolicy Bypass -File scripts/fetch-llama-server.ps1 -Cuda 12.4 -Force
#>
param(
    [string]$Tag = "b13026",
    [ValidateSet("13.5", "12.4")]
    [string]$Cuda = "13.5",
    [switch]$Force
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

$root = Split-Path -Parent $PSScriptRoot
$binDir = Join-Path $root "backend\crates\blue-codex-app\binaries"
$exeOut = Join-Path $binDir "llama-server-x86_64-pc-windows-msvc.exe"
$stamp = Join-Path $binDir "llama-server.version"
$want = "$Tag cuda-$Cuda"

if (-not $Force -and (Test-Path $exeOut) -and (Test-Path $stamp) -and
    ((Get-Content $stamp -Raw).Trim() -eq $want)) {
    Write-Host "llama-server $want already installed in $binDir"
    exit 0
}

$base = "https://github.com/ggml-org/llama.cpp/releases/download/$Tag"
$assets = @(
    "llama-$Tag-bin-win-cuda-$Cuda-x64.zip",
    "cudart-llama-bin-win-cuda-$Cuda-x64.zip"
)

$tmp = Join-Path ([System.IO.Path]::GetTempPath()) "blue-codex-llama-$Tag-cuda-$Cuda"
New-Item -ItemType Directory -Force $tmp | Out-Null
New-Item -ItemType Directory -Force $binDir | Out-Null

# Remove a previous install so DLLs from another build cannot linger.
Get-ChildItem $binDir -Filter *.dll -ErrorAction SilentlyContinue | Remove-Item -Force
if (Test-Path $exeOut) { Remove-Item $exeOut -Force }
if (Test-Path $stamp) { Remove-Item $stamp -Force }

foreach ($asset in $assets) {
    $zip = Join-Path $tmp $asset
    if (-not (Test-Path $zip)) {
        Write-Host "Downloading $base/$asset"
        & curl.exe -L --fail --retry 3 -o "$zip.part" "$base/$asset"
        if ($LASTEXITCODE -ne 0) { throw "download failed: $asset" }
        Move-Item "$zip.part" $zip -Force
    }
    $dest = Join-Path $tmp ([System.IO.Path]::GetFileNameWithoutExtension($asset))
    if (Test-Path $dest) { Remove-Item $dest -Recurse -Force }
    Expand-Archive -Path $zip -DestinationPath $dest -Force

    Get-ChildItem $dest -Recurse -Filter *.dll | ForEach-Object {
        Copy-Item $_.FullName (Join-Path $binDir $_.Name) -Force
    }
    $server = Get-ChildItem $dest -Recurse -Filter llama-server.exe | Select-Object -First 1
    if ($server) { Copy-Item $server.FullName $exeOut -Force }
}

if (-not (Test-Path $exeOut)) { throw "llama-server.exe not found in $($assets[0])" }
Set-Content -Path $stamp -Value $want -Encoding ascii
Remove-Item $tmp -Recurse -Force
Write-Host "Installed llama-server $want to $binDir"
& $exeOut --version
