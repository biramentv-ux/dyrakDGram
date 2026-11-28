# Trusted TDLib binaries are required. This script never downloads unknown DLLs.
[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][string]$TdLibBinDirectory,
    [switch]$CheckOnly
)
Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$source = (Resolve-Path $TdLibBinDirectory).Path
$tdjson = Join-Path $source "tdjson.dll"
if (-not (Test-Path $tdjson -PathType Leaf)) {
    throw "Missing tdjson.dll at $tdjson. Build official TDLib for Windows x64 first."
}
$staging = Join-Path $root "src-tauri/resources/tdlib"
New-Item -ItemType Directory -Force -Path $staging | Out-Null
$dlls = @(Get-ChildItem -LiteralPath $source -Filter "*.dll" -File)
if ($dlls.Count -eq 0) { throw "No native TDLib libraries found." }
Write-Host "Staging trusted TDLib binaries:" -ForegroundColor Cyan
foreach ($dll in $dlls) {
    $hash = (Get-FileHash -LiteralPath $dll.FullName -Algorithm SHA256).Hash
    Write-Host ("{0} : SHA256 {1}" -f $dll.Name,$hash)
    if (-not $CheckOnly) { Copy-Item -LiteralPath $dll.FullName -Destination (Join-Path $staging $dll.Name) -Force }
}
if ($CheckOnly) { Write-Host "Check-only complete"; exit 0 }
Push-Location $root
try {
    if (-not (Get-Command cargo -ErrorAction SilentlyContinue)) { throw "Rust Cargo is missing." }
    cargo tauri --version
    if ($LASTEXITCODE -ne 0) {
        throw "Install Tauri v1 CLI: cargo install tauri-cli --version '^1' --locked"
    }
    cargo test --workspace
    if ($LASTEXITCODE -ne 0) { throw "Rust tests failed; refusing to package." }
    cargo tauri build --bundles nsis
    if ($LASTEXITCODE -ne 0) { throw "NSIS bundling failed." }
    Write-Host "Installer location: target/release/bundle/nsis/" -ForegroundColor Green
} finally { Pop-Location }
