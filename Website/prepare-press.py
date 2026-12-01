#!/usr/bin/env python3
"""Prepare press downloads from the selected repository assets.

Run after editing facts.txt and captions.txt. The downloads directory is generated
and can be recreated for a deployment from a complete repository checkout.
"""
from pathlib import Path
import shutil
import subprocess
import zipfile

website = Path(__file__).resolve().parent
repo = website.parent
downloads = website / "downloads"
screenshots = downloads / "screenshots"
screenshots.mkdir(parents=True, exist_ok=True)

# These older reaction screenshots no longer reflect the current combat rules.
source_screenshots = sorted(
    source
    for source in (repo / "steam/store-page/screenshots").glob("*.png")
    if source.name not in {"03-battle-warlock-phoenix.png", "04-battle-druid-bear.png"}
)
if len(source_screenshots) != 9:
    raise SystemExit("Expected nine current selected screenshots in steam/store-page/screenshots.")


files = {
    website / "facts.txt": downloads / "fact-sheet.txt",
    website / "captions.txt": downloads / "screenshot-captions.txt",

    repo / "steam/store-page/masters/wordmark-reconstruction-2172x724.png": downloads / "alchemy-wordmark.png",
    repo / "steam/store-page/capsules/library-hero-3840x1240.png": downloads / "alchemy-key-art.png",
}
files.update({source: screenshots / source.name for source in source_screenshots})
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
targets = [*files.values(), logo]
for old in downloads.rglob("*"):
    if old.is_file() and old not in targets and old.name != "alchemy-press-kit.zip":
        old.unlink()

temporary_archive = downloads / ".alchemy-press-kit.zip.tmp"
archive = downloads / "alchemy-press-kit.zip"
with zipfile.ZipFile(temporary_archive, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as bundle:
    for target in targets:
        bundle.write(target, Path("alchemy-press-kit") / target.relative_to(downloads))
temporary_archive.replace(archive)

print(f"Prepared {len(targets)} files and {archive.name} ({archive.stat().st_size / 1024 / 1024:.1f} MiB).")
