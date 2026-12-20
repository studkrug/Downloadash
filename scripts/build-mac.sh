#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ "$(uname -s)-$(uname -m)" != Darwin-arm64 ]]; then
  echo 'Build this target on an Apple Silicon macOS system.' >&2
  exit 1
fi
python3 scripts/prepare-mac-tools.py
python3 scripts/prepare-sound.py
npm run test:sound
xcrun swiftc -O scripts/select-in-finder.swift -o bin/mac-arm64/select-in-finder
for name in yt-dlp deno ffmpeg ffprobe select-in-finder sound/separate sound/libonnxruntime.dylib; do
  lipo "bin/mac-arm64/$name" -verify_arch arm64
done
node_modules/.bin/electron-builder --config build/mac-test.cjs --mac dmg --arm64 --publish never
