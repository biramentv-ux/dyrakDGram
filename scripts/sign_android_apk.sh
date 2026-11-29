#!/usr/bin/env bash
# Locally sign a built native-TDLib Android APK with an owner-managed keystore.
# Credential values are read ONLY from environment; private keys stay offline.
set -euo pipefail
[[ $# -eq 3 ]] || {
  echo "Usage: sign_android_apk.sh /abs/native-tdlib-unsigned.apk /abs/new-output-dir FULL_MAIN_SHA" >&2
  exit 2
}
INPUT="$1"
OUT="$2"
SHA="$3"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
KEYSTORE="${ANDROID_RELEASE_KEYSTORE_PATH:-}"
ALIAS="${ANDROID_RELEASE_KEY_ALIAS:-}"
CERT="${ANDROID_EXPECTED_CERT_SHA256:-}"
[[ "$INPUT" == /* && "$OUT" == /* && ! -L "$INPUT" &&
   -s "$INPUT" && ! -e "$OUT" ]] || {
  echo "Use an existing absolute input APK and NEW absolute output directory" >&2; exit 2;
}
[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || { echo "Full exact 40-character source SHA required" >&2; exit 2; }
[[ "$CERT" =~ ^[0-9a-f]{64}$ ]] || { echo "Independently trusted Android cert SHA-256 required" >&2; exit 2; }
[[ -n "$KEYSTORE" && "$KEYSTORE" == /* &&
   -f "$KEYSTORE" && ! -L "$KEYSTORE" ]] || {
  echo "Owner-managed Android release keystore must be supplied outside repository" >&2; exit 2;
}
case "$KEYSTORE" in "$ROOT"/*)
  echo "Never store private signing keys in the project repository" >&2; exit 2;;
esac
[[ -n "$ALIAS" && -n "${ANDROID_KEYSTORE_PASSWORD:-}" &&
   -n "${ANDROID_KEY_PASSWORD:-}" ]] || {
  echo "Local keystore alias and secret environment variables required" >&2; exit 2;
}
for tool in zipalign apksigner python3 sha256sum; do
  command -v "$tool" >/dev/null || { echo "Missing Android SDK tool: $tool" >&2; exit 2; }
done
mkdir -p "$OUT"
ALIGNED="$OUT/.aligned-for-signing.apk"
SIGNED="$OUT/dyrakDGram-android-signed-${SHA:0:12}.apk"
# Never use apksigner --ks-pass pass:SECRET, which would expose it in process args.
zipalign -f -p 4 "$INPUT" "$ALIGNED"
apksigner sign --ks "$KEYSTORE" --ks-key-alias "$ALIAS" \
  --ks-pass env:ANDROID_KEYSTORE_PASSWORD \
  --key-pass env:ANDROID_KEY_PASSWORD \
  --out "$SIGNED" "$ALIGNED"
rm -f "$ALIGNED"
python3 "$ROOT/scripts/check_signed_native_mobile.py" \
  --platform android --artifact "$SIGNED" \
  --expected-android-cert-sha256 "$CERT" \
  --commit "$SHA" --output "$OUT/android-signature-verification.json"
(cd "$OUT" && sha256sum *.apk > SHA256SUMS && sha256sum -c SHA256SUMS)
echo "Android APK signed by owner-provided keystore and actual apksigner cert hash verified."
echo "This does not prove independent crypto audit, real Telegram login or physical device QA."
