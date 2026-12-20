#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
version=$(node -p "require('./package.json').version")
dmg="dist/mac-test/Downloadash-$version-mac-arm64.dmg"
temp=$(mktemp -d)
mount="$temp/mount"
mkdir "$mount"
mounted=false
cleanup() {
  if [[ "$mounted" == true ]]; then hdiutil detach "$mount" || return 1; fi
  # Finder and Electron can finish writing their folder metadata after the test exits.
  for delay in 0 1 2 3; do
    sleep "$delay"
    if rm -rf "$temp"; then return 0; fi
  done
  return 1
}
trap cleanup EXIT
hdiutil verify "$dmg"
hdiutil attach "$dmg" -readonly -nobrowse -mountpoint "$mount"
mounted=true
app="$temp/Downloadash.app"
ditto "$mount/Downloadash.app" "$app"
hdiutil detach "$mount"
mounted=false
codesign --verify --deep --strict "$app"
[[ "$(/usr/libexec/PlistBuddy -c 'Print CFBundleShortVersionString' "$app/Contents/Info.plist")" == "$version" ]]
res="$app/Contents/Resources"
bin="$res/bin"
"$bin/yt-dlp" --version
"$bin/deno" eval 'console.log(Deno.version.deno)'
"$bin/ffmpeg" -v error -f lavfi -i color=s=64x64 -f lavfi -i sine=frequency=440 -t 1 -c:v mpeg4 -c:a aac "$temp/clip.mp4"
clip_url=$(node -p "require('node:url').pathToFileURL(process.argv[1]).href" "$temp/clip.mp4")
"$bin/yt-dlp" --ignore-config --enable-file-urls --js-runtimes "deno:$bin/deno" --ffmpeg-location "$bin" \
  --extract-audio --audio-format mp3 -o "$temp/result.%(ext)s" -- "$clip_url"
[[ "$("$bin/ffprobe" -v error -select_streams a:0 -show_entries stream=codec_name -of csv=p=0 "$temp/result.mp3")" == mp3 ]]
python3 scripts/check-mac-launch.py "$app" "$temp/profile"
python3 scripts/check-mac-launch.py "$app" "$temp/profile-finder" finder
python3 scripts/check-mac-launch.py "$app" "$temp/profile-quality" quality
python3 scripts/check-mac-launch.py "$app" "$temp/profile-bitrate" bitrate
python3 scripts/test-fragment-speed.py "$bin"
node test-queue-ui.js "$res/app.asar"
node test-page-images-ui.cjs "$res/app.asar"
node test-converter-ui.cjs "$res/app.asar" "$bin"
node test-sound-ui.cjs "$res/app.asar" "$bin" release
