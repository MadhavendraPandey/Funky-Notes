"""Restore the reviewed, pinned collection into a fresh data directory."""

import json
from pathlib import Path

from catalog import digest, fetch, repos
from indexer import root, seed

if __name__ == "__main__":
    manifest = json.loads(Path("sources.lock.json").read_text())
    for i, r in enumerate(repos):
        sha, paths = manifest[r]
        (root / (r.split("/")[1] + ".json")).write_text(json.dumps([sha, list(paths)]))
        hashes = {p: k for p, k in paths.items() if k}
        if not hashes:
            continue
        print("Restoring", r, flush=True)
        needed = [p for p, k in hashes.items() if not (root / "raw" / k).is_file()]
        if needed:
            fetch(r, sha, needed, root)
        for key in hashes.values():
            if digest((root / "raw" / key).read_bytes()) != key:
                raise ValueError("Hash mismatch for " + r)
        (root / f"seed{i}.json").write_text(json.dumps([sha, hashes]))
    seed()
