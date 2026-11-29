#!/usr/bin/env bash
# Build a REAL signed iPhone IPA with an already-authorized Apple Developer Team.
# Do not generate or import Apple identities/provisioning/private keys in CI.
set -euo pipefail
[[ "$(uname -s)" == Darwin && $# -eq 3 ]] || {
  echo "Usage (on owner Mac): sign_ios_ipa.sh /abs/ExportOptions.plist /abs/new-output-dir FULL_MAIN_SHA" >&2
  exit 2
}
EXPORT="$1"
OUT="$2"
SHA="$3"
TEAM="${APPLE_EXPECTED_TEAM_ID:-}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
[[ "$EXPORT" == /* && -s "$EXPORT" && ! -L "$EXPORT" &&
   "$OUT" == /* && ! -e "$OUT" ]] || {
  echo "Existing absolute ExportOptions.plist and NEW absolute output directory required" >&2; exit 2;
}
[[ "$SHA" =~ ^[0-9a-f]{40}$ && "$TEAM" =~ ^[A-Z0-9]{10}$ ]] || {
  echo "Exact source commit and owner-controlled Apple Developer Team ID required" >&2; exit 2;
}
for tool in flutter xcodebuild codesign python3 shasum ditto; do
  command -v "$tool" >/dev/null || { echo "Missing macOS signing tool: $tool" >&2; exit 2; }
done
# Native framework MUST be staged and independently audited before signing.
LIB="$ROOT/apple/tdlib_flutter_plugin/ios/Frameworks/libtdjson.xcframework"
test -s "$LIB/Info.plist" || {
  echo "No audited source-built native TDLib XCFramework staged; refuse signing a UI-only IPA" >&2; exit 2;
}
test -s "$ROOT/mobile/ios/Runner.xcodeproj/project.pbxproj" || {
  echo "Hardened generated iOS project missing" >&2; exit 2;
}
python3 "$ROOT/scripts/mobile_platform_audit.py" --platform ios
mkdir -p "$OUT"
(cd "$ROOT/mobile" &&
  flutter build ipa --release --export-options-plist="$EXPORT")
shopt -s nullglob
ipas=("$ROOT"/mobile/build/ios/ipa/*.ipa)
[[ ${#ipas[@]} -eq 1 ]] || { echo "Expected one newly signed iOS IPA" >&2; exit 1; }
SIGNED="$OUT/dyrakDGram-ios-signed-${SHA:0:12}.ipa"
cp "${ipas[0]}" "$SIGNED"
python3 "$ROOT/scripts/check_signed_native_mobile.py" \
  --platform ios --artifact "$SIGNED" \
  --expected-apple-team-id "$TEAM" \
  --commit "$SHA" --output "$OUT/ios-signature-verification.json"
(cd "$OUT" && shasum -a 256 *.ipa > SHA256SUMS && shasum -a 256 -c SHA256SUMS)
echo "Real Apple Team/provisioned iOS IPA built; real codesign and embedded TDLib verified."
echo "No real Telegram account, physical-device acceptance or production audit claimed."
