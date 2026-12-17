"""Cache only repository-local OWASP raster assets referenced by indexed Markdown."""

import concurrent.futures
import json
import posixpath
import re
from urllib.parse import quote, unquote

import httpx

from catalog import digest, repos
from indexer import db, raw, records, root


def cache(item):
    repo, version, p = item
    url = f"https://raw.githubusercontent.com/{repo}/{version}/{quote(p)}"
    try:
        with httpx.stream("GET", url, timeout=20) as r:
            r.raise_for_status()
            b = bytearray()
            for chunk in r.iter_bytes():
                b.extend(chunk)
                if len(b) > 4_000_000:
                    return
        if not b.startswith((b"\x89PNG\r\n\x1a\n", b"\xff\xd8\xff")):
            return
        key = digest(b)
        dest = root / "images" / key
        if not dest.exists():
            with dest.open("xb") as f:
                f.write(b)
        return repo, version, p, key
    except Exception as e:
        print(e)


if __name__ == "__main__":
    (root / "images").mkdir(exist_ok=True)
    work = set()
    with db() as c:
        for repo in repos[1:3]:
            version, paths = json.loads(
                (root / (repo.split("/")[1] + ".json")).read_text()
            )
            for d in records(c):
                if d["repo"] != repo or d["version"] != version:
                    continue
                for src in re.findall(r"!\[.*?\]\(([^ )]+)", raw(d["hash"])):
                    p = posixpath.normpath(
                        posixpath.join(posixpath.dirname(d["path"]), unquote(src))
                    )
                    if (
                        p in paths
                        and p.lower().endswith((".png", ".jpg", ".jpeg"))
                        and not p.startswith(("/", ".."))
                    ):
                        work.add((repo, version, p))
    with concurrent.futures.ThreadPoolExecutor(5) as pool:
        rows = [x for x in pool.map(cache, work) if x]
    with db() as c:
        c.execute(
            "create table if not exists images(repo text,version text,path text,key text,primary key(repo,version,path))"
        )
        c.executemany("insert or ignore into images values(?,?,?,?)", rows)
    print(len(rows), "of", len(work))
