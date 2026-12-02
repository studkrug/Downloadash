"""Verify that the actual packaged main process opens the application page."""
import json
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

app, profile = map(Path, sys.argv[1:3])
live_case = sys.argv[3] if len(sys.argv) == 4 else None
profile.mkdir()
if live_case:
    downloads = profile / ("Мои загрузки #1" if live_case == "finder" else "downloads")
    downloads.mkdir()
    (profile / "settings.json").write_text(json.dumps({"downloadPath": str(downloads), "lang": "en",
        "browser":"auto", "format":"auto", "quality":"480"}))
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
                    if live_case:
                        subprocess.run(["node", "scripts/test-mac-live.cjs", main["webSocketDebuggerUrl"],
                                        live_case, downloads, app], check=True, timeout=155)
                    else:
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
