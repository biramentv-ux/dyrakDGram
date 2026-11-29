# Build real official tdjson.dll from exact source on Windows x64 (developer preview).
[CmdletBinding()]
param(
  [Parameter(Mandatory=$true)][string]$Work,
  [Parameter(Mandatory=$true)][string]$Output
)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
if (-not $IsWindows) { throw 'Windows x64 build host required' }
if (-not [IO.Path]::IsPathFullyQualified($Work) -or
    -not [IO.Path]::IsPathFullyQualified($Output) -or
    $Work -eq $Output -or (Test-Path -LiteralPath $Work) -or
    (Test-Path -LiteralPath $Output)) {
  throw 'Require two different, NEW absolute output paths'
}
$root=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$tdlock=Get-Content (Join-Path $root 'mobile/native/tdlib.lock.json') -Raw | ConvertFrom-Json
$deps=Get-Content (Join-Path $root 'mobile/native/multiplatform-build.lock.json') -Raw | ConvertFrom-Json
if ($tdlock.source.repository -ne 'https://github.com/tdlib/td.git') { throw 'Official TDLib source pin mismatch' }
if ($deps.vcpkg_windows.repository -ne 'https://github.com/microsoft/vcpkg.git') { throw 'vcpkg source repository mismatch' }
if ($deps.vcpkg_windows.triplet -ne 'x64-windows-static') { throw 'Only static x64 vcpkg triplet allowed' }
New-Item -ItemType Directory -Path $Work,$Output -Force | Out-Null

function Invoke-Native([string]$Exe, [string[]]$ArgsList) {
  & $Exe @ArgsList
  if ($LASTEXITCODE -ne 0) { throw "Native build command failed: $Exe (exit $LASTEXITCODE)" }
}
function Checkout-Pinned([string]$Destination,[string]$Url,[string]$Commit,[string]$Tree) {
  New-Item -ItemType Directory -Path $Destination | Out-Null
  Invoke-Native 'git' @('init','-q',$Destination)
  Invoke-Native 'git' @('-C',$Destination,'remote','add','origin',$Url)
  Invoke-Native 'git' @('-C',$Destination,'fetch','--depth','1','origin',$Commit)
  Invoke-Native 'git' @('-C',$Destination,'-c','advice.detachedHead=false','checkout','-q','--detach','FETCH_HEAD')
  $head=(& git -C $Destination rev-parse HEAD).Trim()
  $actualTree=(& git -C $Destination rev-parse 'HEAD^{tree}').Trim()
  if ($head -cne $Commit -or $actualTree -cne $Tree) {
    throw "Verified Git commit/tree mismatch: $Url"
  }
}
$td=Join-Path $Work 'tdlib'
Checkout-Pinned $td $tdlock.source.repository $tdlock.source.revision $tdlock.source.git_tree
$vcpkg=Join-Path $Work 'vcpkg'
Checkout-Pinned $vcpkg $deps.vcpkg_windows.repository $deps.vcpkg_windows.commit $deps.vcpkg_windows.git_tree
Invoke-Native (Join-Path $vcpkg 'bootstrap-vcpkg.bat') @('-disableMetrics')
Invoke-Native (Join-Path $vcpkg 'vcpkg.exe') @('install','--triplet',$deps.vcpkg_windows.triplet,'openssl','zlib','gperf')
$toolchain=Join-Path $vcpkg 'scripts/buildsystems/vcpkg.cmake'
$build=Join-Path $Work 'build'
# VS2022-only CMake generators fail on hosted VS2026 runners. Ninja uses
# the MSVC cl/link toolchain set by ilammy/msvc-dev-cmd regardless of VS year.
if (-not (Get-Command cl.exe -ErrorAction SilentlyContinue)) {
  throw 'MSVC developer command environment is missing'
}
if (-not (Get-Command ninja.exe -ErrorAction SilentlyContinue)) {
  throw 'Ninja is required for version-independent MSVC CMake builds'
}
Invoke-Native 'cmake' @('-S',$td,'-B',$build,'-G','Ninja',
  '-DCMAKE_BUILD_TYPE=Release',
  "-DCMAKE_TOOLCHAIN_FILE=$toolchain",
  '-DVCPKG_TARGET_TRIPLET=x64-windows-static',
  '-DOPENSSL_USE_STATIC_LIBS=ON',
  '-DBUILD_TESTING=OFF','-DTD_ENABLE_JNI=OFF','-DTD_ENABLE_DOTNET=OFF')
Invoke-Native 'cmake' @('--build',$build,'--config','Release','--target','tdjson','--parallel','3')
$dll=Get-ChildItem -Path $build -Recurse -File -Filter 'tdjson.dll' | Where-Object {
  $_.FullName -notmatch '(?i)[\\/]Debug[\\/]'
} | Select-Object -First 1
if (-not $dll) { throw 'Official TDLib build did not emit a Release tdjson.dll' }
$dest=Join-Path $Output 'tdjson.dll'
Copy-Item -LiteralPath $dll.FullName -Destination $dest
$exports=(& dumpbin /exports $dest | Out-String)
if ($LASTEXITCODE -ne 0) { throw 'dumpbin exports failed' }
foreach ($symbol in @('td_create_client_id','td_send','td_receive',
  'td_json_client_create','td_json_client_send','td_json_client_receive','td_json_client_destroy')) {
  if ($exports -notmatch "(?m)\b$symbol\b") { throw "Required native JSON C API export missing: $symbol" }
}
$depInfo=(& dumpbin /dependents $dest | Out-String)
if ($LASTEXITCODE -ne 0) { throw 'dumpbin dependency inspection failed' }
if ($depInfo -match '(?i)lib(crypto|ssl|zlib)\d*\.dll') {
  throw 'Windows developer binary unexpectedly depends on unbundled OpenSSL/zlib DLL'
}
$hash=(Get-FileHash -Algorithm SHA256 -LiteralPath $dest).Hash.ToLowerInvariant()
$provenance=[ordered]@{
  schema_version=1
  status='official-source-and-C-ABI-smoke-only'
  source=$tdlock.source
  vcpkg_pin=$deps.vcpkg_windows
  tdjson_sha256=$hash
  production_release_approved=$false
  independently_audited_dependencies=$false
  windows_signed=$false
  physical_device_telegram_login_verified=$false
}
[IO.File]::WriteAllText((Join-Path $Output 'TDLIB_WINDOWS_PROVENANCE.json'),
  ($provenance | ConvertTo-Json -Depth 10),[Text.Encoding]::UTF8)
Copy-Item (Join-Path $td 'LICENSE_1_0.txt') (Join-Path $Output 'TDLIB_LICENSE_1_0.txt')
Invoke-Native 'python' @((Join-Path $root 'scripts/tdlib_native_smoke.py'),'--library',$dest,'--timeout','30')
[IO.File]::WriteAllText((Join-Path $Output 'SHA256SUMS'),
  "$hash  tdjson.dll$([Environment]::NewLine)",[Text.Encoding]::UTF8)
Write-Host 'Pinned official Windows TDLib C ABI and getAuthorizationState smoke passed.'
Write-Warning 'Unsigned developer preview; no real Telegram login or independent security audit.'
