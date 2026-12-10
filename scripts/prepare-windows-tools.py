"""Stage the verified Windows binaries used by Downloadash 2.1.0."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
HASHES = {
    "deno.exe": "906a1ed48c754ceb91dd2192baaec0e2226b64291b99b630fe0a0a080537def8",
    "ffmpeg.exe": "1a65d5b0b10d8d9a81d2824a3538046a40ed3607c906b335a166add87613f705",
    "yt-dlp.exe": "622ed48023cac1daa52a3bf3a6ac38f03514de214b5f0fa069389fd0f6d17e5c",
    "ffprobe.exe": "02264dfa4f56baaa31e443ece8aa16d397f6b008200e7fd184d22b9009e75fd3",
}
PREVIOUS = "https://github.com/studkrug/Downloadash/releases/download/v2.0.21/Downloadash-Setup-2.0.21.exe"
INSTALLER_SHA = "c3ef55316c88da290aa1b15a8b8d390980c93bdeb892bd33cf3e2f0f22a56415"

def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()

def fetch(url, file):
    request = urllib.request.Request(url, headers={"User-Agent": "Downloadash-release"})
    with urllib.request.urlopen(request, timeout=180) as src, file.open("xb") as dst:
        shutil.copyfileobj(src, dst)

def unpack(tool, archive, dest, *members, archive_type=None):
    options = ["-t" + archive_type] if archive_type else []
    result = subprocess.run([tool, "e", *options, str(archive), "-y", "-o" + str(dest), *members])
    # Some 7-Zip versions warn about the NSIS executable prefix.
    if result.returncode not in (0, 1):
        result.check_returncode()

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--installer", type=Path)
    parser.add_argument("--probe", type=Path)
    parser.add_argument("--bin", type=Path, default=ROOT / "bin")
    parser.add_argument("--sevenzip", default="7z")
    args = parser.parse_args()
    args.bin.mkdir(parents=True, exist_ok=True)
    if all((args.bin / name).is_file() and digest(args.bin / name) == expected for name, expected in HASHES.items()):
        return
    with tempfile.TemporaryDirectory(dir=args.bin) as tmp:
        stage = Path(tmp)
        installer = args.installer or stage / "previous.exe"
        if not args.installer:
            fetch(PREVIOUS, installer)
        if digest(installer) != INSTALLER_SHA:
            raise ValueError("Previous installer SHA-256 mismatch")
        # Read the embedded 7z payload directly, even when 7-Zip recognizes the outer NSIS installer.
        members = ["resources/bin/" + n for n in HASHES if n != "ffprobe.exe"]
        unpack(args.sevenzip, installer, stage, *members, archive_type="7z")
        if args.probe:
            shutil.copyfile(args.probe, stage / "ffprobe.exe")
        else:
            endpoint = "https://api.github.com/repos/GyanD/codexffmpeg/releases/tags/9.0.2"
            req = urllib.request.Request(endpoint, headers={"User-Agent": "Downloadash-release"})
            with urllib.request.urlopen(req, timeout=45) as reply:
                assets = {a["name"]: a["browser_download_url"] for a in json.load(reply)["assets"]}
            name = next(n for n in ("ffmpeg-9.0.2-full_build.zip", "ffmpeg-9.0.2-full_build.7z") if n in assets)
            archive = stage / name
            fetch(assets[name], archive)
            unpack(args.sevenzip, archive, stage, "ffmpeg-9.0.2-full_build/bin/ffprobe.exe")
        for name, expected in HASHES.items():
            if digest(stage / name) != expected:
                raise ValueError("Tool SHA-256 mismatch: " + name)
        for name in HASHES:
            (stage / name).replace(args.bin / name)
        print("Verified four Windows tools")

if __name__ == "__main__":
    main()
