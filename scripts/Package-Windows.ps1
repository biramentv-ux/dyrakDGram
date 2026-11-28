# Build official TDLib yourself. This script deliberately never downloads native DLLs.
[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][string]$TdLibBinDirectory,
    [switch]$CheckOnly,
    [string]$ExpectedTdjsonSha256,
    [string]$SigningCertificateThumbprint,
    [string]$TimestampUrl = "http://timestamp.digicert.com",
    [switch]$RequireSigned
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$source = (Resolve-Path $TdLibBinDirectory).Path
$tdjson = Join-Path $source "tdjson.dll"
if (-not (Test-Path -LiteralPath $tdjson -PathType Leaf)) {
    throw "Missing tdjson.dll at $tdjson. Build official TDLib for Windows x64 first."
}
if ($ExpectedTdjsonSha256) {
    if ($ExpectedTdjsonSha256 -notmatch '^[0-9A-Fa-f]{64}$') {
        throw "ExpectedTdjsonSha256 must contain exactly 64 hex characters."
    }
    $actual = (Get-FileHash -LiteralPath $tdjson -Algorithm SHA256).Hash
    if ($actual -ine $ExpectedTdjsonSha256) {
        throw "Trusted TDLib SHA256 does not match. Refusing to package."
    }
}
if ($SigningCertificateThumbprint -and $SigningCertificateThumbprint -notmatch '^[0-9A-Fa-f]{40}$') {
    throw "SigningCertificateThumbprint must contain exactly 40 hex characters."
}
if ($RequireSigned -and -not $SigningCertificateThumbprint) {
    throw "A signed installer was required, but no signing certificate thumbprint was provided."
}
if ($RequireSigned -and -not $ExpectedTdjsonSha256) {
    throw "A signed installer requires a pinned, independently verified TDLib SHA256 digest."
}

$dlls = @(Get-ChildItem -LiteralPath $source -Filter "*.dll" -File)
if ($dlls.Count -eq 0) { throw "No native TDLib libraries found." }
Write-Host "Official TDLib candidate binaries and their SHA256 checksums:" -ForegroundColor Cyan
foreach ($dll in $dlls) {
    $hash = (Get-FileHash -LiteralPath $dll.FullName -Algorithm SHA256).Hash
    Write-Host ("{0} : SHA256 {1}" -f $dll.Name, $hash)
}
if ($CheckOnly) {
    Write-Host "Native binary preflight completed, nothing packaged or signed."
    exit 0
}

$staging = Join-Path $root "src-tauri/resources/tdlib"
New-Item -ItemType Directory -Force -Path $staging | Out-Null
foreach ($dll in $dlls) {
    Copy-Item -LiteralPath $dll.FullName -Destination (Join-Path $staging $dll.Name) -Force
}
Push-Location $root
try {
    if (-not (Get-Command cargo -ErrorAction SilentlyContinue)) {
        throw "Rust cargo is not installed."
    }
    cargo tauri --version
    if ($LASTEXITCODE -ne 0) {
        throw "Install Tauri v1 CLI: cargo install tauri-cli --version '^1' --locked"
    }
    cargo test --workspace -- --test-threads=1
    if ($LASTEXITCODE -ne 0) { throw "Rust tests failed; refusing to package." }

    cargo tauri build --bundles nsis
    if ($LASTEXITCODE -ne 0) { throw "Tauri failed to build the Windows NSIS installer." }

    $nsisPath = Join-Path $root "target/release/bundle/nsis"
    $installers = @(Get-ChildItem -LiteralPath $nsisPath -Filter "*.exe" -File)
    if ($installers.Count -eq 0) {
        throw "No Windows NSIS installer was produced."
    }

    if ($SigningCertificateThumbprint) {
        $signTool = Get-Command "signtool.exe" -ErrorAction SilentlyContinue
        if (-not $signTool) {
            throw "Windows SDK signtool.exe is missing. Refusing to claim signed packaging."
        }
        foreach ($installer in $installers) {
            # Private keys remain inside the authorized certificate store/HSM.
            & $signTool.Source sign /fd SHA256 /sha $SigningCertificateThumbprint /tr $TimestampUrl /td SHA256 $installer.FullName
            if ($LASTEXITCODE -ne 0) {
                throw "Authenticode signing failed for $($installer.Name)."
            }
            $verification = Get-AuthenticodeSignature -LiteralPath $installer.FullName
            if ($verification.Status -ne [System.Management.Automation.SignatureStatus]::Valid) {
                throw "Windows Authenticode verification failed for $($installer.Name)."
            }
            if ($verification.SignerCertificate.Thumbprint -ine $SigningCertificateThumbprint) {
                throw "Installer signer certificate does not match the requested certificate."
            }
            & $signTool.Source verify /pa /v $installer.FullName
            if ($LASTEXITCODE -ne 0) {
                throw "Windows SDK signature verification failed for $($installer.Name)."
            }
        }
        Write-Host "All generated installers are Authenticode SIGNED and VERIFIED." -ForegroundColor Green
    } else {
        Write-Warning "UNSIGNED developer installer only. Production signing is NOT complete."
    }

    $hashFile = Join-Path $nsisPath "SHA256SUMS.txt"
    $checksums = @($installers | ForEach-Object {
        $digest = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
        "{0}  {1}" -f $digest, $_.Name
    })
    [System.IO.File]::WriteAllLines($hashFile, [string[]]$checksums, [System.Text.Encoding]::UTF8)
    Write-Host "Installer SHA256 manifest: $hashFile" -ForegroundColor Cyan
    Write-Host "Installer location: target/release/bundle/nsis/" -ForegroundColor Green
} finally {
    Pop-Location
}
