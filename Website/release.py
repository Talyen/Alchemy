"""Publish the marketing site when the public build changes."""

import hashlib
from pathlib import Path
import subprocess
import sys
from urllib.error import HTTPError
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parent
DIST = ROOT / "dist"
FINGERPRINT = "release-fingerprint.txt"
PRODUCTION = "https://alchemythegame.com"


def fingerprint(directory):
    digest = hashlib.sha256()
    for path in sorted(p for p in directory.rglob("*") if p.is_file()):
        if path.relative_to(directory).as_posix() == FINGERPRINT:
            continue
        file_digest = hashlib.sha256()
        with path.open("rb") as contents:
            for chunk in iter(lambda: contents.read(1024 * 1024), b""):
                file_digest.update(chunk)
        digest.update(path.relative_to(directory).as_posix().encode())
        digest.update(b"\0")
        digest.update(file_digest.digest())
    return digest.hexdigest()


def live_fingerprint():
    try:
        with urlopen(f"{PRODUCTION}/{FINGERPRINT}", timeout=15) as response:
            return response.read(128).decode("ascii").strip()
    except HTTPError as error:
        if error.code != 404:
            raise
        return None


def main():
    subprocess.run([sys.executable, str(ROOT / "build.py")], check=True)
    digest = fingerprint(DIST)
    if live_fingerprint() == digest:
        print("The public site already serves this build.")
        return

    receipt = DIST / FINGERPRINT
    receipt.write_text(digest + "\n", encoding="ascii")
    subprocess.run([
        "vercel", "deploy", str(DIST), "--project", "alchemy-marketing-site",
        "--scope", "talyen-s-projects", "--archive=tgz", "--prod",
        "--yes", "--non-interactive",
    ], check=True)


if __name__ == "__main__":
    main()
