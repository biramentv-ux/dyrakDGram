#!/usr/bin/env bash
# Build official source-pinned TDLib for macOS or iOS device + simulator.
# Developer preview only. A signed production release remains fail-closed.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PROFILE="${1:?Usage: build_official_tdlib_apple.sh macos|ios NEW_ABS_WORK NEW_ABS_OUTPUT}"
WORK="${2:?Pass new absolute workdir}"
OUTPUT="${3:?Pass new absolute output dir}"
[[ "$PROFILE" == macos || "$PROFILE" == ios ]] || { echo "Invalid Apple build profile" >&2; exit 2; }
[[ "$WORK" == /* && "$OUTPUT" == /* && "$WORK" != "$OUTPUT" ]] || {
  echo "New absolute disjoint output paths required" >&2; exit 2;
}
[[ ! -e "$WORK" && ! -e "$OUTPUT" ]] || {
  echo "Existing output would overwrite provenance; refusing" >&2; exit 2;
}
[[ "$(uname -s)" == Darwin ]] || { echo "Apple TDLib requires macOS and Xcode" >&2; exit 2; }
for tool in git cmake ninja python3 nm otool xcrun xcodebuild brew codesign; do
  command -v "$tool" >/dev/null || { echo "Missing Apple build tool: $tool" >&2; exit 2; }
done
mkdir -p "$WORK" "$OUTPUT"
PINS="$(python3 - "$ROOT/mobile/native/tdlib.lock.json" <<'PY'
import json,sys
with open(sys.argv[1],encoding="utf8") as file: lock=json.load(file)
s=lock["source"]
assert s["repository"]=="https://github.com/tdlib/td.git" and s["license"]=="BSL-1.0"
assert len(s["revision"])==len(s["git_tree"])==40
print(s["revision"], s["git_tree"])
PY
)"
REV="${PINS%% *}"; TREE="${PINS##* }"
TD="$WORK/tdlib"
git init -q "$TD"
git -C "$TD" remote add origin https://github.com/tdlib/td.git
git -C "$TD" fetch --depth 1 origin "$REV"
git -C "$TD" -c advice.detachedHead=false checkout -q --detach FETCH_HEAD
test "$(git -C "$TD" rev-parse HEAD)" = "$REV"
test "$(git -C "$TD" rev-parse 'HEAD^{tree}')" = "$TREE"
test -s "$TD/LICENSE_1_0.txt"
cp "$TD/LICENSE_1_0.txt" "$OUTPUT/TDLIB_LICENSE_1_0.txt"

verify() {
  local path="$1" platform="$2"
  test -s "$path"
  python3 "$ROOT/scripts/verify_apple_tdlib.py" --library "$path" --platform "$platform"
}

if [[ "$PROFILE" == macos ]]; then
  # Statically link Homebrew SSL to avoid unbundled /opt/homebrew references.
  SSL="$(brew --prefix openssl@3)"
  test -s "$SSL/lib/libssl.a"
  test -s "$SSL/lib/libcrypto.a"
  cmake -S "$TD" -B "$WORK/macos-build" -G Ninja \
    -DCMAKE_BUILD_TYPE=Release -DBUILD_TESTING=OFF -DTD_ENABLE_JNI=OFF \
    -DOPENSSL_USE_STATIC_LIBS=TRUE -DOPENSSL_ROOT_DIR="$SSL" \
    -DOPENSSL_INCLUDE_DIR="$SSL/include" \
    -DOPENSSL_SSL_LIBRARY="$SSL/lib/libssl.a" \
    -DOPENSSL_CRYPTO_LIBRARY="$SSL/lib/libcrypto.a" \
    -DCMAKE_POSITION_INDEPENDENT_CODE=ON
  cmake --build "$WORK/macos-build" --target tdjson \
    --parallel "${TDLIB_APPLE_BUILD_JOBS:-3}"
  BIN="$(find "$WORK/macos-build" \( -type f -o -type l \) -name libtdjson.dylib -print -quit)"
  test -n "$BIN"
  cp -L "$BIN" "$OUTPUT/libtdjson.dylib"
  install_name_tool -id @rpath/libtdjson.dylib "$OUTPUT/libtdjson.dylib"
  verify "$OUTPUT/libtdjson.dylib" macos
  python3 "$ROOT/scripts/tdlib_native_smoke.py" --library "$OUTPUT/libtdjson.dylib" --timeout 30
else
  # Upstream explicitly requires host-generated files before iOS cross-compile.
  cmake -S "$TD" -B "$WORK/host-source-gen" -G Ninja \
    -DTD_GENERATE_SOURCE_FILES=ON -DCMAKE_BUILD_TYPE=Release -DBUILD_TESTING=OFF
  cmake --build "$WORK/host-source-gen" --target prepare_cross_compiling \
    --parallel "${TDLIB_APPLE_BUILD_JOBS:-3}"

  BEEWARE="$WORK/Python-Apple-support"
  git init -q "$BEEWARE"
  git -C "$BEEWARE" remote add origin https://github.com/beeware/Python-Apple-support.git
  BEEWARE_COMMIT=6f43aba0ddd5a9f52f39775d0141bd4363614020
  git -C "$BEEWARE" fetch --depth 1 origin "$BEEWARE_COMMIT"
  git -C "$BEEWARE" -c advice.detachedHead=false checkout -q --detach FETCH_HEAD
  test "$(git -C "$BEEWARE" rev-parse HEAD)" = "$BEEWARE_COMMIT"
  git -C "$BEEWARE" apply "$TD/example/ios/Python-Apple-support.patch"

  # Historical upstream example builds OpenSSL 3.1.5. Never mark this as
  # security-approved or signed production delivery without dependency upgrade.
  (cd "$BEEWARE" && SOURCE_DATE_EPOCH=1 ZERO_AR_DATE=1 \
    make OpenSSL-iOS OpenSSL-iOS-simulator)

  for variant in iOS iOS-simulator; do
    SSL="$BEEWARE/merge/$variant/openssl"
    test -s "$SSL/lib/libssl.a"
    test -s "$SSL/lib/libcrypto.a"
    test -d "$SSL/include"
    if [[ "$variant" == iOS ]]; then
      sdk=OS; arch=arm64; name=ios-device
    else
      sdk=SIMULATOR; arch='arm64;x86_64'; name=ios-simulator
    fi
    BUILD="$WORK/build-$name"
    cmake -S "$TD" -B "$BUILD" -G Ninja \
      -DCMAKE_TOOLCHAIN_FILE="$TD/CMake/iOS.cmake" \
      -DIOS_PLATFORM="$sdk" -DIOS_ARCH="$arch" \
      -DCMAKE_BUILD_TYPE=Release -DBUILD_TESTING=OFF \
      -DTD_ENABLE_JNI=OFF -DTD_ENABLE_DOTNET=OFF \
      -DCMAKE_POSITION_INDEPENDENT_CODE=ON \
      -DOPENSSL_FOUND=1 -DOPENSSL_INCLUDE_DIR="$SSL/include" \
      -DOPENSSL_CRYPTO_LIBRARY="$SSL/lib/libcrypto.a" \
      -DOPENSSL_SSL_LIBRARY="$SSL/lib/libssl.a" \
      -DOPENSSL_LIBRARIES="$SSL/lib/libcrypto.a;$SSL/lib/libssl.a"
    cmake --build "$BUILD" --target tdjson --parallel "${TDLIB_APPLE_BUILD_JOBS:-3}"
    BIN="$(find "$BUILD" \( -type f -o -type l \) -name libtdjson.dylib -print -quit)"
    test -n "$BIN"
    # iOS supports third-party dynamic code inside frameworks, not bare dylibs.
    FRAMEWORK="$OUTPUT/$name/libtdjson.framework"
    mkdir -p "$FRAMEWORK/Headers/td/telegram"
    cp -L "$BIN" "$FRAMEWORK/libtdjson"
    cp "$TD/td/telegram/td_json_client.h" "$FRAMEWORK/Headers/td/telegram/"
    cp "$BUILD/td/telegram/tdjson_export.h" "$FRAMEWORK/Headers/td/telegram/"
    install_name_tool -id @rpath/libtdjson.framework/libtdjson "$FRAMEWORK/libtdjson"
    apple_platform=iPhoneOS
    [[ "$variant" != iOS-simulator ]] || apple_platform=iPhoneSimulator
    python3 - "$FRAMEWORK/Info.plist" "$apple_platform" <<'PY'
import plistlib
import sys

with open(sys.argv[1], "wb") as file:
    plistlib.dump({
        "CFBundleDevelopmentRegion": "en",
        "CFBundleExecutable": "libtdjson",
        "CFBundleIdentifier": "eu.dyrakarmy.libtdjson",
        "CFBundleInfoDictionaryVersion": "6.0",
        "CFBundleName": "libtdjson",
        "CFBundlePackageType": "FMWK",
        "CFBundleShortVersionString": "1.0",
        "CFBundleVersion": "1",
        "CFBundleSupportedPlatforms": [sys.argv[2]],
    }, file)
PY
    # Refresh the local ad-hoc Mach-O signature after editing its load command.
    # This uses no Apple identity and is not distribution signing.
    codesign --force --sign - "$FRAMEWORK"
    verify "$FRAMEWORK/libtdjson" "$name"
  done
  xcodebuild -create-xcframework \
    -framework "$OUTPUT/ios-device/libtdjson.framework" \
    -framework "$OUTPUT/ios-simulator/libtdjson.framework" \
    -output "$OUTPUT/libtdjson.xcframework"
  test -s "$OUTPUT/libtdjson.xcframework/Info.plist"
fi

python3 "$ROOT/scripts/verify_apple_tdlib.py" \
  --manifest "$OUTPUT/TDLIB_APPLE_PROVENANCE.json" \
  --source-lock "$ROOT/mobile/native/tdlib.lock.json" \
  --output-dir "$OUTPUT" --platform "$PROFILE"
(cd "$OUTPUT" && find . -type f ! -path ./SHA256SUMS -print0 | xargs -0 shasum -a 256 > SHA256SUMS)
echo "Official Apple TDLib build passed source, ABI and dependency checks: $PROFILE"
echo "Not Apple-signed, notarized, security-audited or verified on a real Telegram account."
