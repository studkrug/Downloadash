"""Publish the matching Mac and Windows artifacts from one successful stable tag build."""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess


def gh(*args):
    return subprocess.check_output(["gh", *args], text=True).strip()


def digest(path, algorithm):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, algorithm).digest()


def verify_files(folder, version):
    exe = "Downloadash-Setup-" + version + ".exe"
    dmg = "Downloadash-" + version + "-mac-arm64.dmg"
    files = [folder / n for n in (exe, exe + ".blockmap", "latest.yml", dmg)]
    if {p.name for p in folder.iterdir()} != {p.name for p in files} or any(p.stat().st_size == 0 for p in files):
        raise ValueError("Unexpected or missing release artifacts")
    manifest = files[2].read_text("utf8")
    def field(name):
        return re.findall(r"^\s*(?:- )?" + name + r": (.+)$", manifest, re.M)
    checksum = base64.b64encode(digest(files[0], "sha512")).decode()
    if (field("version") != [version] or field("path") != [exe] or field("url") != [exe]
            or field("size") != [str(files[0].stat().st_size)] or field("sha512") != [checksum, checksum]):
        raise ValueError("Windows update feed does not match the installer")
    return files


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("folder", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    version = json.loads(Path("package.json").read_text("utf8"))["version"]
    if not re.fullmatch(r"\d+\.\d+\.\d+", version):
        raise ValueError("Expected a stable version")
    files = verify_files(args.folder, version)
    if args.check:
        return
    tag = "v" + version
    repo = os.environ["GITHUB_REPOSITORY"]
    ref = os.environ["GITHUB_REF"]
    head = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()
    if ref == "refs/heads/ci/publish-v2.1.0" and tag == "v2.1.0":
        # Only tag the tested branch tip, and never replace an existing tag.
        if gh("api", f"repos/{repo}/git/ref/heads/ci/publish-v2.1.0", "--jq", ".object.sha") != head:
            raise ValueError("The release branch changed during testing")
        remote = subprocess.check_output(["git", "ls-remote", "--refs", "origin", "refs/tags/" + tag], text=True)
        if not remote.strip():
            gh("api", "--method", "POST", f"repos/{repo}/git/refs", "-f", "ref=refs/tags/" + tag, "-f", "sha=" + head)
    elif ref != "refs/tags/" + tag:
        raise ValueError("Release reference and package version differ")
    if gh("api", f"repos/{repo}/commits/{tag}", "--jq", ".sha") != head:
        raise ValueError("The remote tag points to a different commit")
    def release(*args):
        return gh("release", *args, "--repo", repo)
    listed = json.loads(release("list", "--limit", "100", "--json", "tagName,isDraft"))
    if not any(r["tagName"] == tag for r in listed):
        release("create", tag, "--verify-tag", "--draft", "--title", "Downloadash " + version,
                "--notes-file", "RELEASE_NOTES_" + tag + ".md")
    def state():
        return json.loads(release("view", tag, "--json", "assets,isDraft,isPrerelease,url"))
    info = state()
    if info["isPrerelease"]:
        raise ValueError("Existing release is marked as a prerelease")
    remote = {a["name"] for a in info["assets"]}
    missing = [p for p in files if p.name not in remote]
    if missing and info["isDraft"]:
        release("upload", tag, *(str(p) for p in missing))
    assets = {a["name"]: a for a in state()["assets"]}
    if set(assets) != {p.name for p in files}:
        raise ValueError("Draft asset list differs from the verified build")
    for file in files:
        asset = assets[file.name]
        if asset["size"] != file.stat().st_size or asset["digest"] != "sha256:" + digest(file, "sha256").hex():
            raise ValueError("Uploaded asset mismatch: " + file.name)
    if info["isDraft"]:
        release("edit", tag, "--draft=false", "--latest")
    if state()["isDraft"] or gh("api", f"repos/{repo}/releases/latest", "--jq", ".tag_name") != tag:
        raise RuntimeError("GitHub has not confirmed the public stable release")
    print(info["url"])


if __name__ == "__main__":
    main()
