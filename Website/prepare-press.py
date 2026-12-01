#!/usr/bin/env python3
"""Prepare press downloads from the selected repository assets.

Run after editing facts.txt and captions.txt. The downloads directory is generated
and can be recreated for a deployment from a complete repository checkout.
"""
from pathlib import Path
import json
from PIL import Image
import shutil
import subprocess
import zipfile

website = Path(__file__).resolve().parent
repo = website.parent
downloads = website / "downloads"
screenshots = downloads / "screenshots"
screenshots.mkdir(parents=True, exist_ok=True)

crop_specs = json.loads((website / "gallery-crops.json").read_text())
detail_dir = downloads / "details"
detail_dir.mkdir(exist_ok=True)
original_dir = repo / "steam/store-page/screenshots"

files = {
    website / "facts.txt": downloads / "fact-sheet.txt",
    website / "captions.txt": downloads / "screenshot-captions.txt",

    repo / "steam/store-page/masters/wordmark-reconstruction-2172x724.png": downloads / "alchemy-wordmark.png",
    repo / "steam/store-page/capsules/library-hero-3840x1240.png": downloads / "alchemy-key-art.png",
    repo / "steam/store-page/capsules/store-header-920x430.png": downloads / "alchemy-store-header.png",
    repo / "steam/store-page/capsules/store-vertical-748x896.png": downloads / "alchemy-vertical-art.png",
    repo / "steam/store-page/capsules/shortcut-icon-256.png": downloads / "alchemy-app-icon.png",
}
details = []
for spec in crop_specs.values():
    source = Path(spec["source"])
    target = detail_dir / (spec["stem"] + ".png")
    if source.parent == Path("details"):
        files[website / "media" / source] = target
        continue
    original = original_dir / source
    files[original] = screenshots / source
    with Image.open(original) as capture:
        left, top, right, bottom = spec["box"]
        if not (0 <= left < right <= capture.width and 0 <= top < bottom <= capture.height):
            raise ValueError(f"Crop outside screenshot: {source}")
        capture.crop((left, top, right, bottom)).save(target)
    details.append(target)
missing = [str(source) for source in files if not source.is_file()]
if missing:
    raise SystemExit("Missing press inputs:\n" + "\n".join(missing))

for source, target in files.items():
    shutil.copy2(source, target)

# Code-only worktrees omit the logo master. Read that exact tracked file from Git when needed.
logo_path = "assets/sources/2d Assets/Game Sources/Branding/Logos/Alchemy Logo/Alchemy Logo - 2400x1792.png"
logo = downloads / "alchemy-logo.png"
if (repo / logo_path).is_file():
    shutil.copy2(repo / logo_path, logo)
else:
    with logo.open("wb") as output:
        subprocess.run(["git", "show", "HEAD:" + logo_path], cwd=repo, stdout=output, check=True)
targets = [*files.values(), *details, logo]
screenshots_zip = downloads / "alchemy-screenshots.zip"
press_zip = downloads / "alchemy-press-kit.zip"
archives = {press_zip, screenshots_zip}
for old in downloads.rglob("*"):
    if old.is_file() and old not in targets and old not in archives:
        old.unlink()


def bundle_files(archive, items):
    temporary_archive = downloads / f".{archive.name}.tmp"
    with zipfile.ZipFile(temporary_archive, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as bundle:
        for target in items:
            bundle.write(target, Path(archive.stem) / target.relative_to(downloads))
    temporary_archive.replace(archive)
    print(f"Prepared {archive.name} with {len(items)} files ({archive.stat().st_size / 1024 / 1024:.1f} MiB).")


bundle_files(press_zip, targets)
bundle_files(screenshots_zip, [target for target in targets if target.parent in (screenshots, detail_dir)
                              or target.name == "screenshot-captions.txt"])
