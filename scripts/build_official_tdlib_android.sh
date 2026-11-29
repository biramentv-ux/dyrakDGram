#!/usr/bin/env bash
# Official TDLib + pinned OpenSSL 3.5.x Android JNI source-build for ONE ABI.
# Real native ELF only. Unsigned dev preview, NO account/device security approval.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ABI="${1:?Usage: build_official_tdlib_android.sh arm64-v8a|armeabi-v7a|x86_64 NEW_ABS_WORK NEW_ABS_OUTPUT}"
WORK="${2:?Missing NEW absolute work path}"
OUTPUT="${3:?Missing NEW absolute output path}"
case "$ABI" in arm64-v8a|armeabi-v7a|x86_64) ;; *) echo "Unsupported ABI" >&2; exit 2;; esac
[[ "$WORK" == /* && "$OUTPUT" == /* && "$WORK" != "$OUTPUT" ]] || {
  echo "New disjoint absolute work/output paths required" >&2; exit 2;
}
[[ ! -e "$WORK" && ! -e "$OUTPUT" ]] || {
  echo "Never overwrite previous native build/provenance" >&2; exit 2;
}
[[ "$(uname -s)" == Linux ]] || { echo "Linux Android NDK host required" >&2; exit 2; }
for tool in git cmake ninja make perl python3 readelf nm; do
  command -v "$tool" >/dev/null || { echo "Missing build prerequisite: $tool" >&2; exit 2; }
done
NDK="${ANDROID_NDK_HOME:-${ANDROID_NDK_ROOT:-}}"
[[ -d "$NDK/toolchains/llvm/prebuilt/linux-x86_64" ]] || {
  echo "Real Android NDK is missing; specify ANDROID_NDK_HOME" >&2; exit 2;
}
export ANDROID_NDK_HOME="$NDK" ANDROID_NDK_ROOT="$NDK"
export PATH="$NDK/toolchains/llvm/prebuilt/linux-x86_64/bin:$PATH"
mkdir -p "$WORK" "$OUTPUT"
eval "$(python3 - "$ROOT/mobile/native/tdlib.lock.json" "$ROOT/mobile/native/multiplatform-build.lock.json" "$ABI" <<'PY'
import json,shlex,sys
td=json.load(open(sys.argv[1],encoding="utf8"))["source"]
o=json.load(open(sys.argv[2],encoding="utf8"))["openssl_android"]
abi=sys.argv[3]
assert td["repository"]=="https://github.com/tdlib/td.git"
assert o["repository"]=="https://github.com/openssl/openssl.git" and o["version"]=="3.5.5"
assert o["android_api"]==24 and abi in o["configure"]
for k,v in {"TD_REV":td["revision"],"TD_TREE":td["git_tree"],"SSL_REV":o["commit"],
            "SSL_TREE":o["git_tree"],"SSL_TARGET":o["configure"][abi]}.items():
    assert k in ("SSL_TARGET",) or len(v)==40
    print(k+"="+shlex.quote(v))
PY
)"
checkout_verified() {
  local directory="$1" remote="$2" commit="$3" tree="$4"
  git init -q "$directory"
  git -C "$directory" remote add origin "$remote"
  git -C "$directory" fetch --depth 1 origin "$commit"
  git -C "$directory" -c advice.detachedHead=false checkout -q --detach FETCH_HEAD
  [[ "$(git -C "$directory" rev-parse HEAD)" == "$commit" ]]
  [[ "$(git -C "$directory" rev-parse HEAD^{tree})" == "$tree" ]] || {
    echo "Independent pinned Git tree mismatch: $remote" >&2; exit 1;
  }
}
TD="$WORK/tdlib"
SSL_SRC="$WORK/openssl-src"
checkout_verified "$TD" https://github.com/tdlib/td.git "$TD_REV" "$TD_TREE"
checkout_verified "$SSL_SRC" https://github.com/openssl/openssl.git "$SSL_REV" "$SSL_TREE"
test -s "$TD/LICENSE_1_0.txt"
test -s "$SSL_SRC/LICENSE.txt"

# CMake's own host generators must run BEFORE cross-compilation.
cmake -S "$TD" -B "$WORK/host-generate" -G Ninja \
  -DTD_GENERATE_SOURCE_FILES=ON -DCMAKE_BUILD_TYPE=Release -DBUILD_TESTING=OFF
cmake --build "$WORK/host-generate" --target prepare_cross_compiling \
  --parallel "${TDLIB_ANDROID_BUILD_JOBS:-2}"

SSL_PREFIX="$WORK/openssl-installed"
(cd "$SSL_SRC" && ./Configure "$SSL_TARGET" -D__ANDROID_API__=24 \
  no-shared no-tests no-apps "--prefix=$SSL_PREFIX" \
  && make -j "${TDLIB_ANDROID_BUILD_JOBS:-2}" \
  && make install_sw)
test -s "$SSL_PREFIX/lib64/libcrypto.a" || test -s "$SSL_PREFIX/lib/libcrypto.a"
if [[ -s "$SSL_PREFIX/lib64/libcrypto.a" ]]; then SSL_LIB="$SSL_PREFIX/lib64"; else SSL_LIB="$SSL_PREFIX/lib"; fi
test -s "$SSL_LIB/libssl.a"

BUILD="$WORK/tdlib-android-build"
cmake -S "$TD" -B "$BUILD" -G Ninja \
  "-DCMAKE_TOOLCHAIN_FILE=$NDK/build/cmake/android.toolchain.cmake" \
  "-DANDROID_ABI=$ABI" -DANDROID_PLATFORM=android-24 \
  -DANDROID_STL=c++_static \
  -DCMAKE_BUILD_TYPE=Release -DBUILD_TESTING=OFF \
  -DTD_ENABLE_JNI=OFF -DTD_ENABLE_DOTNET=OFF \
  -DOPENSSL_ROOT_DIR="$SSL_PREFIX" -DOPENSSL_USE_STATIC_LIBS=ON \
  "-DOPENSSL_INCLUDE_DIR=$SSL_PREFIX/include" \
  "-DOPENSSL_SSL_LIBRARY=$SSL_LIB/libssl.a" \
  "-DOPENSSL_CRYPTO_LIBRARY=$SSL_LIB/libcrypto.a" \
  -DCMAKE_POSITION_INDEPENDENT_CODE=ON
cmake --build "$BUILD" --target tdjson --parallel "${TDLIB_ANDROID_BUILD_JOBS:-2}"
BIN="$(find "$BUILD" -type f -name libtdjson.so | head -n 1)"
test -n "$BIN"
mkdir -p "$OUTPUT/jniLibs/$ABI"
cp "$BIN" "$OUTPUT/jniLibs/$ABI/libtdjson.so"
BIN="$OUTPUT/jniLibs/$ABI/libtdjson.so"
case "$ABI" in
  arm64-v8a) MACHINE='AArch64' ;;
  armeabi-v7a) MACHINE='ARM' ;;
  x86_64) MACHINE='Advanced Micro Devices X86-64' ;;
esac
readelf -h "$BIN" | grep -Eq "Machine:.*$MACHINE" || {
  echo "Wrong Android ELF CPU architecture for $ABI" >&2; exit 1;
}
for symbol in td_create_client_id td_send td_receive \
              td_json_client_create td_json_client_send td_json_client_receive td_json_client_destroy; do
  nm -D --defined-only "$BIN" | grep -Eq "[[:space:]]$symbol$" || {
    echo "Missing official Android native JSON C export: $symbol" >&2; exit 1;
  }
done
# Statically linked OpenSSL/C++ should leave only Android system .so deps.
readelf -d "$BIN" > "$OUTPUT/ELF_NEEDED_$ABI.txt"
if grep -Ei 'NEEDED.*(libssl|libcrypto|libc$+_shared)' "$OUTPUT/ELF_NEEDED_$ABI.txt"; then
  echo "Unbundled third-party Android native dependency" >&2; exit 1;
fi
cp "$TD/LICENSE_1_0.txt" "$OUTPUT/TDLIB_LICENSE_1_0.txt"
cp "$SSL_SRC/LICENSE.txt" "$OUTPUT/OPENSSL_LICENSE.txt"
python3 - "$ROOT" "$OUTPUT" "$ABI" <<'PY'
import hashlib,json,pathlib,sys
root,out,abi=pathlib.Path(sys.argv[1]),pathlib.Path(sys.argv[2]),sys.argv[3]
td=json.loads((root/"mobile/native/tdlib.lock.json").read_text())
deps=json.loads((root/"mobile/native/multiplatform-build.lock.json").read_text())
binary=out/"jniLibs"/abi/"libtdjson.so"
data={"schema_version":1,"abi":abi,"tdlib_source":td["source"],
      "openssl_source":deps["openssl_android"],
      "tdjson_sha256":hashlib.sha256(binary.read_bytes()).hexdigest(),
      "production_release_approved":False,"android_signed":False,
      "independent_dependency_audit_approved":False,
      "real_android_emulator_verified":False,"physical_device_telegram_login_verified":False}
(out/"TDLIB_ANDROID_PROVENANCE.json").write_text(json.dumps(data,indent=2)+"\n")
PY
(cd "$OUTPUT" && find jniLibs -type f -name '*.so' -print0 | xargs -0 sha256sum > SHA256SUMS)
echo "Official pinned TDLib Android ELF ABI built for: $ABI"
echo "Unsigned developer preview only. Android emulator E2E and security audit outstanding."
