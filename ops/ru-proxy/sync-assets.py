#!/usr/bin/env python3
"""Mirror published CRM assets for the Russian Nginx proxy."""
import re
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory

ORIGINS = ("https://crssnab.com", "https://crssnab.lovable.app")
ASSETS = Path("/var/www/crss-proxy-static/assets")
ASSET_RE = re.compile(rb'(?:/assets/|assets/|\./)([A-Za-z0-9_.-]+\.(?:js|css))(?=["\'])')


def download(origin, path):
    return subprocess.check_output(
        ["curl", "-4fsS", "--compressed", "--connect-timeout", "4",
         "--max-time", "8", origin + path],
        stderr=subprocess.DEVNULL,
    )


def load_asset(name):
    target = ASSETS / name
    if target.is_file():
        return target.read_bytes()

    for origin in ORIGINS * 2:
        try:
            content = download(origin, f"/assets/{name}")
        except subprocess.CalledProcessError:
            continue
        if content.strip() and not content.lstrip().startswith(b"<"):
            with TemporaryDirectory(dir=ASSETS.parent) as folder:
                staged = Path(folder) / name
                staged.write_bytes(content)
                staged.chmod(0o644)
                staged.replace(target)
            return content

    raise RuntimeError(f"Download incomplete: {name}")


def main():
    page = download(ORIGINS[0], "/requests")
    pending = {item.decode() for item in ASSET_RE.findall(page)}
    if not any(name.startswith("index-") and name.endswith(".js") for name in pending):
        raise RuntimeError("The published page did not reference an application module")

    seen = set()
    failures = []
    with ThreadPoolExecutor(max_workers=8) as executor:
        while pending:
            batch = {executor.submit(load_asset, name): name for name in pending}
            seen.update(pending)
            pending = set()
            for result, name in batch.items():
                try:
                    content = result.result()
                except RuntimeError as exc:
                    failures.append(str(exc))
                    continue
                if name.endswith(".js"):
                    pending.update(item.decode() for item in ASSET_RE.findall(content))
            pending.difference_update(seen)

    if failures:
        raise RuntimeError("\n".join(failures))
    print(f"Verified {len(seen)} published JS/CSS files")


if __name__ == "__main__":
    main()
