"""Capture verified path and hash metadata without copying document text."""

import json

from indexer import db, files, records, repos


def capture():
    manifest = {}
    with db() as c:
        for i, r in enumerate(repos):
            s = c.execute("select * from sources where repo=?", (r,)).fetchone()
            docs = [d for d in records(c, enabled=False) if d["repo"] == r]
            assert docs and all(d["version"] == s["sha"] for d in docs)
            paths = {d["path"]: d["hash"] for d in reversed(docs)}
            if s["notice"]:
                paths[files[i]] = s["notice"]
            for row in c.execute("select path from images where repo=?", (r,)):
                paths[row[0]] = ""
            manifest[r] = [s["sha"], paths]
    with open("sources.lock.json", "x") as out:
        json.dump(manifest, out, indent=2)


if __name__ == "__main__":
    capture()
