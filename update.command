#!/bin/sh
set -eu

URL="https://github.com/NourZohdy/cinnamon-boost/releases/latest/download/cinnamon-boost.zip"
ROOT="$(CDPATH= cd -- "$(dirname "$0")" && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

ZIP="$TMP/cinnamon-boost.zip"
STAGE="$TMP/stage"
mkdir -p "$STAGE"

echo "Downloading the Cinnamon Boost update..."
if command -v curl >/dev/null 2>&1; then
  curl -fsSL --max-time 60 "$URL" -o "$ZIP"
elif command -v wget >/dev/null 2>&1; then
  wget -q --timeout=60 -O "$ZIP" "$URL"
else
  echo "Neither curl nor wget is available." >&2
  exit 1
fi

if command -v unzip >/dev/null 2>&1; then
  unzip -oq "$ZIP" -d "$STAGE"
elif command -v tar >/dev/null 2>&1; then
  tar -xf "$ZIP" -C "$STAGE"
else
  echo "Neither unzip nor tar is available." >&2
  exit 1
fi

if [ ! -f "$STAGE/manifest.json" ] || [ -L "$STAGE/manifest.json" ]; then
  echo "The ZIP is missing a valid manifest.json at its root." >&2
  exit 1
fi

if find "$STAGE" -type l | grep -q .; then
  echo "The ZIP contains an unsafe symbolic link." >&2
  exit 1
fi

VERSION="$(node -e "const v=JSON.parse(require('fs').readFileSync(process.argv[1],'utf8')).version;if(typeof v!=='string'||!/^\d+(\.\d+){0,3}$/.test(v))process.exit(1);console.log(v)" "$STAGE/manifest.json" 2>/dev/null || \
  sed -n 's/.*"version"[[:space:]]*:[[:space:]]*"\([0-9.]*\)".*/\1/p' "$STAGE/manifest.json" | head -n 1)"

if [ -z "$VERSION" ]; then
  echo "The ZIP has an invalid extension version." >&2
  exit 1
fi

cp -R "$STAGE"/. "$ROOT"/
[ -f "$ROOT/update.command" ] && chmod +x "$ROOT/update.command" || true

echo "Updated to Cinnamon Boost $VERSION. Open Cinnamon Boost popup -> Reload extension (or reload in chrome://extensions), then refresh Label Studio."
