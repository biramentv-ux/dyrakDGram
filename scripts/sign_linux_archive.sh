#!/usr/bin/env bash
# Human-authorized OpenPGP detached signature for a built Linux distributable.
# Private key stays with local GPG agent/smartcard, never in GitHub Actions.
set -euo pipefail
[[ $# -eq 4 ]] || {
  echo "Usage: sign_linux_archive.sh /abs/app.tar.gz /abs/new-output-dir FULL_MAIN_SHA TRUSTED_40HEX_FINGERPRINT" >&2
  exit 2
}
SOURCE="$1"
OUT="$2"
SHA="$3"
SIGNER="$4"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RING="${LINUX_TRUSTED_GPG_KEYRING:-}"
RING_HASH="${LINUX_TRUSTED_GPG_KEYRING_SHA256:-}"
[[ "$SOURCE" == /* && -s "$SOURCE" && ! -L "$SOURCE" &&
   "$OUT" == /* && ! -e "$OUT" ]] || {
  echo "Existing absolute signed input and NEW absolute output required" >&2; exit 2;
}
[[ "$SHA" =~ ^[0-9a-f]{40}$ && "$SIGNER" =~ ^[A-F0-9]{40}$ &&
   "$RING_HASH" =~ ^[0-9a-f]{64}$ ]] || {
  echo "Full SHA, independently trusted signer fingerprint and public keyring SHA256 required" >&2; exit 2;
}
[[ "$RING" == /* && -s "$RING" && ! -L "$RING" ]] || {
  echo "Trusted public keyring must be a real absolute regular file" >&2; exit 2;
}
for tool in gpg gpgv python3 sha256sum; do
  command -v "$tool" >/dev/null || { echo "Missing $tool" >&2; exit 2; }
done
mkdir -p "$OUT"
TARGET="$OUT/$(basename "$SOURCE")"
cp "$SOURCE" "$TARGET"
SIGNATURE="$TARGET.sig"
# This uses the system GPG agent/keyring (or smartcard) and prompts locally if
# needed. It never asks for/export private key bytes or a password string.
gpg --detach-sign --armor --local-user "$SIGNER" --output "$SIGNATURE" "$TARGET"
python3 "$ROOT/scripts/check_signed_native_desktop.py" \
  --platform linux --archive "$TARGET" --signature "$SIGNATURE" \
  --keyring "$RING" --keyring-sha256 "$RING_HASH" \
  --signer-fingerprint "$SIGNER" --commit "$SHA" \
  --output "$OUT/linux-signature-verification.json"
(cd "$OUT" && sha256sum "$(basename "$TARGET")" "$(basename "$SIGNATURE")" > SHA256SUMS &&
 sha256sum -c SHA256SUMS)
echo "Owner-signed GPG archive verified with independently pinned public keyring/fingerprint."
echo "Real Telegram/device acceptance and dependency audit remain separate gates."
