#!/usr/bin/env bash
# Test the exact DMG selected for release, including the effect of its signature.
set -euo pipefail
image=$1
expected=$2
printf '%s  %s\n' "$expected" "$image" | shasum -a 256 -c -
tmp=$(mktemp -d)
mount="$tmp/mount"
mkdir "$mount"
mounted=false
cleanup() {
  if [[ "$mounted" == true ]]; then hdiutil detach "$mount" || return 1; fi
  rm -rf "$tmp"
}
trap cleanup EXIT
hdiutil verify "$image"
hdiutil attach "$image" -readonly -nobrowse -mountpoint "$mount"
mounted=true
app="$tmp/Downloadash.app"
ditto "$mount/Downloadash.app" "$app"
hdiutil detach "$mount"
mounted=false
codesign --verify --deep --strict "$app"
mkdir -p dist/mac-acceptance
report=dist/mac-acceptance/report.txt
echo "DMG SHA-256 $expected" > "$report"
sw_vers >> "$report"
codesign -dv "$app" 2>&1 | grep -E 'Signature=|Authority=|TeamIdentifier=' >> "$report" || true
if spctl --assess --type execute -vv "$app" >> "$report" 2>&1; then
  echo 'Gatekeeper: accepted' >> "$report"
else
  echo 'Gatekeeper: rejected' >> "$report"
fi
if xcrun stapler validate "$app" >> "$report" 2>&1; then
  echo 'Stapled ticket: valid' >> "$report"
else
  echo 'Stapled ticket: not validated' >> "$report"
fi
failed=0
python3 scripts/benchmark-mac-downloader.py "$app/Contents/Resources/bin/yt-dlp" | tee -a "$report"
for test in finder images search youtube pinterest instagram vk tiktok vk-mp3 cancel; do
  echo "Testing $test"
  if python3 scripts/check-mac-launch.py "$app" "$tmp/profile-$test" "$test" > "$tmp/$test.log" 2>&1; then
    grep '^LIVE_RESULT ' "$tmp/$test.log" | tee -a "$report"
  else
    failed=1
    if ! grep '^LIVE_RESULT ' "$tmp/$test.log" | tee -a "$report"; then
      echo "LIVE_RESULT $test FAIL test process did not complete" | tee -a "$report"
      tail -n 8 "$tmp/$test.log"
    fi
  fi
done
exit "$failed"
