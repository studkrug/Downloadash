"""Stage pinned Apple Silicon tools in bin/mac-arm64. Uses only the Python standard library."""
import hashlib
import shutil
import tarfile
import tempfile
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "dist" / "mac-prep-inputs"
BIN = ROOT / "bin" / "mac-arm64"
RELEASES = "https://github.com/{}/releases/download/{}/{}"


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def fetch(repo, tag, asset, cache_name, checksum):
    path = CACHE / cache_name
    if path.is_file() and sha256(path) == checksum:
        return path
    url = RELEASES.format(repo, tag, asset)
    print(f"Fetching {asset}", flush=True)
    with tempfile.TemporaryDirectory(dir=CACHE) as tmp:
        download = Path(tmp) / "download"
        with urllib.request.urlopen(url, timeout=90) as response, download.open("wb") as out:
            shutil.copyfileobj(response, out)
        if sha256(download) != checksum:
            raise ValueError(f"SHA-256 mismatch for {asset}")
        download.replace(path)
    return path


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    BIN.mkdir(parents=True, exist_ok=True)
    ytdlp = fetch("yt-dlp/yt-dlp", "2026.11.23", "yt-dlp_macos", "yt-dlp_macos",
                  "57654854886d0398a798895aadf5173e2749fbb5e249b9f3728022ab376e11fb")
    deno = fetch("denoland/deno", "v2.9.0", "deno-aarch64-apple-darwin.zip", "deno.zip",
                 "2d11cf0505d4600a4492de8d07456a7a5e7eedebf68bdcbcb9092f520fcde0f1")
    ffmpeg = fetch("jellyfin/jellyfin-ffmpeg", "v8.1.3-2", "jellyfin-ffmpeg_8.1.3-2_portable_macarm64-gpl.tar.xz",
                   "ffmpeg.tar.xz", "d898cc819e7c4e9219d6410ddbdaada0838f14bec6ff89e283639915394cb43f")
    with tempfile.TemporaryDirectory(dir=BIN) as tmp:
        stage = Path(tmp)
        shutil.copyfile(ytdlp, stage / "yt-dlp")
        with zipfile.ZipFile(deno) as archive, archive.open("deno") as src, (stage / "deno").open("wb") as out:
            shutil.copyfileobj(src, out)
        with tarfile.open(ffmpeg, "r:xz") as archive:
            for name in ("ffmpeg", "ffprobe"):
                with archive.extractfile(name) as src, (stage / name).open("wb") as out:
                    shutil.copyfileobj(src, out)
        for tool in stage.iterdir():
            tool.chmod(0o755)
            tool.replace(BIN / tool.name)
    print(f"Verified and staged yt-dlp, Deno, FFmpeg and ffprobe in {BIN}")


if __name__ == "__main__":
    main()
