#!/usr/bin/env bash
# Linux-only official native TDLib build and executable proof.
# This produces a CI developer artifact, not a signed release or an E2E login receipt.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOCK="$ROOT/mobile/native/tdlib.lock.json"
WORK="${1:?Usage: scripts/build_official_tdlib_linux.sh /absolute/output-directory}"
case "$WORK" in /*) ;; *) echo "Output path must be absolute" >&2; exit 2;; esac
if [[ -e "$WORK" ]]; then
  echo "Refusing existing build output; use an empty new directory" >&2; exit 2
fi
if [[ "$(uname -s)" != Linux ]] || [[ "$(uname -m)" != x86_64 ]]; then
  echo "Linux x86_64 build runner required" >&2; exit 2
fi
for tool in cmake git g++ python3 sha256sum nm ldd readelf; do
  command -v "$tool" >/dev/null || { echo "Missing tool: $tool" >&2; exit 2; }
done
mkdir -p "$WORK"
export DYRAKDGRAM_NATIVE_BUILD_DIR="$WORK"
readarray -t PIN < <(python3 - "$LOCK" <<'PY'
import json,sys
data=json.load(open(sys.argv[1],encoding='utf8'))
assert data['source']['repository']=='https://github.com/tdlib/td.git'
assert data['source']['license']=='BSL-1.0'
assert len(data['source']['revision'])==40 and len(data['source']['git_tree'])==40
print(data['source']['revision'])
print(data['source']['git_tree'])
PY
)
REV="${PIN[0]}"
TREE="${PIN[1]}"
TD="$WORK/tdlib-source"
git init -q "$TD"
git -C "$TD" remote add origin https://github.com/tdlib/td.git
git -C "$TD" fetch --depth 1 origin "$REV"
git -C "$TD" -c advice.detachedHead=false checkout -q --detach FETCH_HEAD
test "$(git -C "$TD" rev-parse HEAD)" = "$REV"
test "$(git -C "$TD" rev-parse HEAD^{tree})" = "$TREE"
test -s "$TD/LICENSE_1_0.txt"

cmake -S "$TD" -B "$WORK/tdlib-build" -DCMAKE_BUILD_TYPE=Release \
    -DCMAKE_POSITION_INDEPENDENT_CODE=ON -DTD_ENABLE_JNI=OFF -DTD_ENABLE_DOTNET=OFF
cmake --build "$WORK/tdlib-build" --target tdjson --parallel "${TDLIB_BUILD_JOBS:-2}"
BIN="$(find "$WORK/tdlib-build" -type f -name 'libtdjson.so*' | head -n 1)"
if [[ -z "$BIN" || ! -s "$BIN" ]]; then
  echo "Official libtdjson.so not built" >&2; exit 1
fi
readelf -h "$BIN" | grep -q 'Machine:.*Advanced Micro Devices X86-64'
for SYMBOL in td_json_client_create td_json_client_send td_json_client_receive td_json_client_destroy td_create_client_id td_send td_receive; do
  nm -D --defined-only "$BIN" | grep -Eq "[[:space:]]${SYMBOL}$" || {
    echo "Missing official TDLib JSON export: $SYMBOL" >&2; exit 1;
  }
done
if ldd "$BIN" | grep -Fq 'not found'; then
  echo "Unresolved Linux shared TDLib runtime dependencies" >&2
  ldd "$BIN" >&2; exit 1
fi
python3 "$ROOT/scripts/tdlib_native_smoke.py" --library "$BIN" --timeout 30
PREVIEW="$WORK/native-preview"
mkdir -p "$PREVIEW/tdlib"
cp "$BIN" "$PREVIEW/tdlib/libtdjson.so"
cp "$TD/LICENSE_1_0.txt" "$PREVIEW/tdlib/LICENSE_1_0.txt"
test -s "$ROOT/target/release/dyrak-dgram"
cp "$ROOT/target/release/dyrak-dgram" "$PREVIEW/dyrak-dgram"
cat > "$PREVIEW/run.sh" <<'SH'
#!/usr/bin/env bash
set -euo pipefail
BASE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export DYRAKDGRAM_TDLIB_LIBRARY="$BASE/tdlib/libtdjson.so"
exec "$BASE/dyrak-dgram" "$@"
SH
chmod +x "$PREVIEW/run.sh" "$PREVIEW/dyrak-dgram"
cp "$ROOT/docs/NATIVE_TDLIB.md" "$PREVIEW/NATIVE_TDLIB.md"
(cd "$PREVIEW" && sha256sum dyrak-dgram tdlib/libtdjson.so run.sh tdlib/LICENSE_1_0.txt > SHA256SUMS)
python3 - "$LOCK" "$PREVIEW" "$BIN" "$WORK" <<'PY'
import datetime,hashlib,json,pathlib,platform,sys
lock=json.loads(pathlib.Path(sys.argv[1]).read_text())
preview=pathlib.Path(sys.argv[2]); native=pathlib.Path(sys.argv[3]); work=pathlib.Path(sys.argv[4])
hash_file=lambda path: hashlib.sha256(path.read_bytes()).hexdigest()
data={
 "schema_version":1,"status":"CI-source-and-ABI-smoke-only",
 "production_release_approved":False,
 "physical_device_telegram_login_verified":False,
 "native_tdlib_source":lock["source"],
 "native_tdlib_sha256":hash_file(native),
 "gui_sha256":hash_file(preview/"dyrak-dgram"),
 "dependencies":["system OpenSSL","system zlib","system SQLite","system C++ runtime"],
 "system":platform.platform(),
 "toolchain":"CMake official tdjson release target",
 "built_at_utc":datetime.datetime.now(datetime.timezone.utc).isoformat()
}
(preview/"TDLIB_BUILD_PROVENANCE.json").write_text(json.dumps(data,indent=2)+"\n")
PY
ARCHIVE="$WORK/dyrakDGram-native-tdlib-linux-x64-${GITHUB_SHA:-local}.tar.gz"
tar -czf "$ARCHIVE" -C "$PREVIEW" .
test -s "$ARCHIVE"
echo "OFFICIAL LINUX NATIVE TDLib ABI+getAuthorizationState CHECK PASSED"
echo "Developer preview: $ARCHIVE"
echo "No Telegram account login, signed release, or physical-device QA was performed."
