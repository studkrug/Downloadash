"""Verify that the actual packaged main process opens the application page."""
import json
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

app, profile = map(Path, sys.argv[1:])
profile.mkdir()
with subprocess.Popen([app / "Contents/MacOS/Downloadash", f"--user-data-dir={profile}",
                       "--remote-debugging-address=127.0.0.1", "--remote-debugging-port=0"]) as child:
    try:
        deadline = time.monotonic() + 40
        while time.monotonic() < deadline:
            if child.poll() is not None:
                raise RuntimeError(f"Downloadash exited during startup ({child.returncode})")
            try:
                port = int((profile / "DevToolsActivePort").read_text().splitlines()[0])
                with urllib.request.urlopen(f"http://127.0.0.1:{port}/json/list", timeout=2) as response:
                    pages = json.load(response)
                main = next((page for page in pages if page.get("type") == "page" and
                             page["url"].endswith("/app.asar/index.html")), None)
                if main:
                    subprocess.run(["node", "scripts/capture-mac-window.cjs", main["webSocketDebuggerUrl"],
                                    "dist/mac-test/Downloadash-mac.png"], check=True, timeout=25)
                    print("Packaged Downloadash opened its main page")
                    break
            except (OSError, IndexError, ValueError):
                pass
            time.sleep(0.25)
        else:
            raise RuntimeError("Downloadash did not open its main page")
    finally:
        child.terminate()
        try:
            child.wait(timeout=5)
        except subprocess.TimeoutExpired:
            child.kill()
