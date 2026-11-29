#!/usr/bin/env bash
# Explicit human-authorized Developer ID + notarization of a verified Tauri .app.
# Requires a pre-existing macOS Keychain identity and notarytool profile.
# Does NOT import or create any credentials, nor certify Telegram functionality.
set -euo pipefail
[[ "$(uname -s)" == Darwin ]] || { echo "macOS host with Xcode required" >&2; exit 2; }
[[ $# -eq 4 ]] || {
  echo "Usage: sign_notarize_macos.sh /abs/path/dyrakDGram.app /abs/new-output-dir FULL_MAIN_SHA EXPECTED_TEAM_ID" >&2
  exit 2
}
APP="$1"
OUT="$2"
SHA="$3"
TEAM="$4"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
IDENTITY="${APPLE_DEVELOPER_IDENTITY:-}"
NOTARY="${APPLE_NOTARY_KEYCHAIN_PROFILE:-}"
[[ "$APP" == /* && "$OUT" == /* && "$APP" != "$OUT" ]] || {
  echo "Absolute app and output paths required" >&2; exit 2;
}
[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || { echo "Full Git SHA required" >&2; exit 2; }
[[ "$TEAM" =~ ^[A-Z0-9]{10}$ ]] || { echo "Expected real Apple Team ID required" >&2; exit 2; }
[[ -d "$APP" && ! -L "$APP" && ! -e "$OUT" ]] || {
  echo "Missing app or output already exists (refusing overwrite)" >&2; exit 2;
}
[[ -n "$IDENTITY" && -n "$NOTARY" ]] || {
  echo "Owner must configure APPLE_DEVELOPER_IDENTITY and APPLE_NOTARY_KEYCHAIN_PROFILE locally" >&2
  exit 2
}
for tool in codesign spctl xcrun ditto python3 security; do
  command -v "$tool" >/dev/null || { echo "Missing $tool" >&2; exit 2; }
done
LIB="$APP/Contents/Resources/resources/tdlib/libtdjson.dylib"
test -s "$LIB"
# Validate official native JSON ABI BEFORE signing any app.
python3 "$ROOT/scripts/verify_apple_tdlib.py" --library "$LIB" --platform macos
# Identity must already exist in the authorized macOS Keychain.
security find-identity -v -p codesigning | grep -F -- "$IDENTITY" >/dev/null || {
  echo "Expected Developer ID Application identity absent from macOS Keychain" >&2; exit 2;
}
mkdir -p "$OUT"
# Sign inside out with a trusted Developer ID identity, never --deep --sign.
codesign --force --timestamp --options runtime --sign "$IDENTITY" "$LIB"
codesign --force --timestamp --options runtime --sign "$IDENTITY" "$APP"
codesign --verify --deep --strict --verbose=2 "$APP"
SUBMISSION="$OUT/dyrakDGram-notarization-submission.zip"
ditto -c -k --sequesterRsrc --keepParent "$APP" "$SUBMISSION"
unzip -tq "$SUBMISSION"
xcrun notarytool submit "$SUBMISSION" --keychain-profile "$NOTARY" \
  --wait --output-format json > "$OUT/notarization-result.json"
python3 - "$OUT/notarization-result.json" <<'PY'
import json,sys
with open(sys.argv[1],encoding="utf8") as source:
    receipt=json.load(source)
if receipt.get("status")!="Accepted" or not receipt.get("id"):
    raise SystemExit("Apple notarization did not return Accepted; block signed distribution")
print("Apple notarization accepted; UUID:",receipt["id"])
PY
rm -f "$SUBMISSION"
xcrun stapler staple "$APP"
xcrun stapler validate "$APP"
spctl --assess --type execute --verbose=4 "$APP"
python3 "$ROOT/scripts/check_signed_native_desktop.py" \
  --platform macos --app "$APP" --team-id "$TEAM" \
  --commit "$SHA" --output "$OUT/macos-signature-verification.json"
FINAL="$OUT/dyrakDGram-macos-signed-notarized-${SHA:0:12}.zip"
ditto -c -k --sequesterRsrc --keepParent "$APP" "$FINAL"
unzip -tq "$FINAL"
(cd "$OUT" && shasum -a 256 *.zip > SHA256SUMS && shasum -a 256 -c SHA256SUMS)
echo "Real macOS signature, notarization and stapling verified against expected Team ID."
echo "Physical hardware/account QA, independent dependency audit and strict release gate still required."
