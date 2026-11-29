#!/usr/bin/env bash
# Builds from OFFICIAL pinned upstream sources. Does not sign or distribute.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOCK="$ROOT/mobile/native/tdlib.lock.json"
REV="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["source"]["revision"])' "$LOCK")"
TREE="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["source"]["git_tree"])' "$LOCK")"
DEST="${1:?Usage: scripts/build-tdlib-android.sh /absolute/build/dir}"
case "$DEST" in /*) ;; *) echo 'Build directory must be absolute' >&2; exit 2;; esac
# Never run the official example's default OpenSSL 1.1.1 build. It is EOL.
# A human-reviewed, hash-pinned 3.x+ OpenSSL and toolchain are prerequisites.
python3 - "$LOCK" <<'PY'
import json, sys
lock = json.load(open(sys.argv[1], encoding="utf-8"))
unresolved = [d["name"] for d in lock["external_dependencies"] if
              d["version"] == "UNRESOLVED" or not d.get("sha256")]
if unresolved:
    sys.stderr.write("Refusing Android build without audited dependency versions "
                     "and SHA256 pins: " + ", ".join(unresolved) + "\\n")
    sys.exit(4)
PY
mkdir -p "$DEST"
if [[ ! -e "$DEST/td/.git" ]]; then
  git clone https://github.com/tdlib/td.git "$DEST/td"
fi
git -C "$DEST/td" fetch origin "$REV"
git -C "$DEST/td" checkout --detach "$REV"
actual_rev="$(git -C "$DEST/td" rev-parse HEAD)"
actual_tree="$(git -C "$DEST/td" rev-parse HEAD^{tree})"
[[ "$actual_rev" == "$REV" && "$actual_tree" == "$TREE" ]] || {
 echo 'Official upstream commit/tree mismatch - aborting' >&2; exit 1;
}
echo "Pinned TDLib checkout verified: $REV ($TREE)"
echo 'Verify/pin Android SDK, NDK, OpenSSL and zlib before proceeding.'
echo 'Official JSON build commands (run from td/example/android):'
echo "  ./check-environment.sh"
echo "  ./fetch-sdk.sh"
echo "  # Use separately verified OpenSSL >=3.x and its pinned source/binary hashes."
echo "  # Do not use the upstream script's legacy OpenSSL 1.1.1 default."
echo "  ./build-tdlib.sh '' '' '' '' 'JSON' '24' 'arm64-v8a armeabi-v7a x86_64'"
echo 'Do not distribute any binaries until scripts/mobile_tdlib_audit.py approves exact ABIs, exported symbols and hashes.'
