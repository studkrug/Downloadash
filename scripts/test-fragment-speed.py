"""Exercise the packaged downloader against identical HLS segments on a delayed local server."""
import functools
import json
import statistics
import subprocess
import sys
import tempfile
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

tools = Path(sys.argv[1]).resolve()
ffmpeg = tools / ("ffmpeg.exe" if sys.platform == "win32" else "ffmpeg")
downloader = tools / ("yt-dlp.exe" if sys.platform == "win32" else "yt-dlp")
with tempfile.TemporaryDirectory() as tmp:
    folder = Path(tmp)
    subprocess.run([ffmpeg, "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=160x90:r=10",
                    "-f", "lavfi", "-i", "sine=440", "-t", "16", "-c:v", "libx264", "-g", "10",
                    "-sc_threshold", "0", "-c:a", "aac", "-f", "hls", "-hls_time", "1", "-hls_list_size", "0",
                    folder / "clip.m3u8"], check=True)

    class Handler(SimpleHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_GET(self):
            if self.path.endswith(".ts"):
                time.sleep(0.12)
            super().do_GET()

    with ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=tmp)) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        url = f"http://127.0.0.1:{server.server_port}/clip.m3u8"
        args = json.loads(subprocess.check_output(["node", "-p",
            "JSON.stringify(require('./download-args').buildArgs(process.argv[1],false,{format:'auto'},"
            "{ffmpeg:process.argv[2],downloadPath:process.argv[3]}))", url, str(ffmpeg), tmp], text=True))
        samples = {"serial": [], "candidate": []}
        hashes = set()
        for i, variant in enumerate(("serial", "candidate", "candidate", "serial")):
            command = args.copy()
            if variant == "serial":
                command[command.index("--concurrent-fragments") + 1] = "1"
            output = folder / f"result-{i}.mp4"
            command[command.index("-o") + 1] = str(output)
            start = time.perf_counter()
            subprocess.run([downloader, *command], stdout=subprocess.DEVNULL, check=True)
            samples[variant].append(time.perf_counter() - start)
            hashes.add(subprocess.check_output([ffmpeg, "-v", "error", "-i", output, "-map", "0:v:0",
                       "-map", "0:a:0", "-f", "streamhash", "-hash", "sha256", "-"]))
        server.shutdown()
    assert len(hashes) == 1, "Decoded video or audio changed"
    print("HLS_MEDIAN_SECONDS", {name: round(statistics.median(values), 3) for name, values in samples.items()})
