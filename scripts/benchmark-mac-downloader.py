"""Compare the startup cost of the two official builds at identical versions."""
import hashlib
import json
import statistics
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

base = "https://github.com/yt-dlp/yt-dlp/releases/download/2026.11.23/"
digest = "43fc87fc581f64b48c366ce20b9cacb9c2949cc1ac4b9eca56fe25ac52dbb63b"
with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    archive = root / "onedir.zip"
    urllib.request.urlretrieve(base + "yt-dlp_macos.zip", archive)
    with archive.open("rb") as stream:
        assert hashlib.file_digest(stream, "sha256").hexdigest() == digest
    subprocess.run(["ditto", "-x", "-k", archive, root / "unpacked"], check=True)
    tools = [Path(sys.argv[1]), root / "unpacked/yt-dlp_macos"]
    samples = [[], []]
    for i in (0, 1, 1, 0, 0, 1):
        start = time.perf_counter()
        version = subprocess.check_output([tools[i], "--ignore-config", "--version"], text=True).strip()
        assert version == "2026.11.23", version
        samples[i].append(round(time.perf_counter() - start, 3))
    print("STARTUP_SECONDS", json.dumps(dict(single=samples[0], directory=samples[1],
        medians=[statistics.median(s) for s in samples])))
