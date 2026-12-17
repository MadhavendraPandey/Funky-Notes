import csv
import io
import json
import re
import zipfile
from urllib.parse import urlsplit

import httpx
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.middleware.trustedhost import TrustedHostMiddleware

from catalog import digest, fetch
from indexer import (
    criteria,
    db,
    duplicates,
    initialize,
    kinds,
    log,
    overlap,
    put,
    raw,
    records,
    refresh,
    register,
    root,
    statuses,
    topics,
    weights,
)

initialize()
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])


@app.middleware("http")
async def guard(req: Request, call_next):
    if req.method != "GET" and (
        req.headers.get("x-workbench") != "1"
        or req.headers.get("origin", str(req.base_url).rstrip("/"))
        != str(req.base_url).rstrip("/")
    ):
        return Response(status_code=403)
    res = await call_next(req)
    res.headers["Content-Security-Policy"] = (
        "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
    )
    res.headers["Referrer-Policy"] = "no-referrer"
    res.headers["X-Content-Type-Options"] = "nosniff"
    return res


def require(ok, msg="Invalid input"):
    if not ok:
        raise HTTPException(400, msg)


@app.get("/api/state")
def state(q: str = ""):
    with db() as c:
        rows = list(records(c, q))
        pairs = (
            duplicates(tuple((d["id"], d["hash"]) for d in rows if d["hash"]))
            if not q
            else []
        )
        for d in rows:
            d.pop("heads")
        return dict(
            docs=rows,
            topics=topics,
            kinds=kinds,
            statuses=statuses,
            criteria=criteria,
            weights=weights,
            pairs=pairs,
            sources=[dict(s) for s in c.execute("select * from sources")],
            logs=[
                dict(l)
                for l in c.execute("select * from logs order by rowid desc limit 100")
            ],
        )


@app.get("/api/notice/{sid}")
def notice(sid: int):
    with db() as c:
        s = c.execute("select notice from sources where id=?", (sid,)).fetchone()
        require(s and s[0])
        return Response(raw(s[0]), media_type="text/plain")


@app.get("/api/doc/{id}")
def document(id: int):
    with db() as c:
        ds = list(records(c))
        d = next((x for x in ds if x["id"] == id), None)
        require(d, "Resource unavailable")
        images = {
            p: k
            for p, k in c.execute(
                "select path,key from images where repo=? and version=?",
                (d["repo"], d["version"]),
            )
        }
        return dict(
            **d,
            images=images,
            body=raw(d["hash"]),
            related=[overlap(d, x) for x in ds if x != d],
        )


@app.get("/api/images/{key}")
def image(key: str):
    require(re.fullmatch("[a-f0-9]{64}", key))
    dest = root / "images" / key
    require(dest.is_file())
    b = dest.read_bytes()
    require(digest(b) == key)
    return Response(
        b, media_type="image/png" if b.startswith(b"\x89PNG") else "image/jpeg"
    )


class Review(BaseModel):
    ids: list[int]
    status: int | None = None
    kind: int | None = None
    tags: list[int] | None = None
    scores: list[int] | None = None


@app.post("/api/review")
def review(r: Review):
    changes = r.model_dump(exclude_unset=True, exclude={"ids"})
    if "status" in changes:
        require(r.status in range(9))
    if "kind" in changes:
        require(r.kind in range(12))
    if "tags" in changes:
        require(r.tags and len(set(r.tags)) == len(r.tags) and all(i in range(16) for i in r.tags))
    if r.scores is not None:
        require(
            len(r.scores) == 7 and all(0 <= n <= m for n, m in zip(r.scores, weights))
        )
    with db() as c:
        c.execute("begin immediate")
        for id in set(r.ids):
            row = c.execute("select review from docs where id=?", (id,)).fetchone()
            require(row)
            c.execute(
                "update docs set review=? where id=?",
                (json.dumps({**json.loads(row[0]), **changes}), id),
            )
            if "tags" in changes or "kind" in changes:
                refresh(c, id)
    return True


def validate(url):
    require(
        re.fullmatch(r'https://[a-zA-Z0-9.-]+(?:/[^\s\\<>"]*)?', url),
        "Use an HTTPS public URL",
    )
    host = urlsplit(url).hostname
    require(
        host
        and re.fullmatch(r"(?:[a-z0-9-]+\.)+[a-z]{2,}", host)
        and not host.endswith((".local", ".localhost", ".internal"))
    )


class Source(BaseModel):
    url: str = Field(max_length=1500)
    name: str = Field(min_length=1, max_length=100)
    git: bool = False
    description: str = Field(default="", max_length=500)
    topic: int = Field(default=0, ge=0, le=15)


@app.post("/api/source")
def add(s: Source):
    validate(s.url)
    repo = ""
    if s.git:
        require(
            re.fullmatch(r"https://github.com/[\w-]+/[\w.-]+", s.url)
            and ".." not in s.url
            and not s.url.endswith("/."),
            "Use https://github.com/owner/repository",
        )
        repo = s.url[19:]
    with db() as c:
        require(
            not c.execute("select 1 from sources where url=?", (s.url,)).fetchone(),
            "Already registered",
        )
        sid = register(c, s.name, s.url, repo)
        if not repo:
            put(
                c,
                sid,
                "",
                title=s.name,
                description=s.description,
                ts=[s.topic],
                kind=11,
            )
        log(c, sid, "Registered")
    return sid


@app.post("/api/toggle/{sid}")
def toggle(sid: int):
    with db() as c:
        c.execute("update sources set enabled=1-enabled where id=?", (sid,))
    return True


def valid_path(p):
    return (
        len(p) < 700
        and p.lower().endswith(".md")
        and not re.search(r"[\\:\x00-\x1f]", p)
        and not set(p.split("/")) & {"", ".", ".."}
    )


class Scan(BaseModel):
    paths: list[str] = Field(default_factory=list, max_length=300)
    sha: str = ""
    confirmed: bool = False


@app.post("/api/scan/{sid}")
def scan(sid: int, b: Scan):
    with db() as c:
        s = c.execute("select * from sources where id=?", (sid,)).fetchone()
        require(s and s["repo"])
        repo = s["repo"]
        try:
            tree = (
                httpx.get(
                    "https://api.github.com/repos/"
                    + repo
                    + "/git/trees/HEAD?recursive=1",
                    timeout=35,
                )
                .raise_for_status()
                .json()
            )
            sha = tree["sha"]
            require(
                re.fullmatch("[0-9a-f]{40}", sha) and not tree["truncated"],
                "Incomplete tree",
            )
            paths = [
                i["path"]
                for i in tree["tree"]
                if i["mode"] in ("100644", "100755")
                and valid_path(i["path"])
                and i.get("size", 0) < 1500000
            ]
            known = [
                i[0] for i in c.execute("select path from docs where sid=?", (sid,))
            ]
            lic = next(
                (
                    i["path"]
                    for i in tree["tree"]
                    if re.fullmatch(r"LICENSE(\.md|\.txt)?", i["path"], re.IGNORECASE)
                ),
                None,
            )
            if not b.paths:
                log(
                    c,
                    sid,
                    "Upstream changed" if s["sha"] and sha != s["sha"] else "Checked",
                )
                return dict(paths=paths, sha=sha, known=known, license=lic)
            require(
                sha == b.sha and set(b.paths) <= set(paths), "Rescan before importing"
            )
            require(lic and b.confirmed, "Check and confirm the source licence")
            notice = fetch(repo, sha, [lic], root)[lic]
            if s["notice"]:
                require(
                    notice == s["notice"], "Licence changed. Automatic update paused."
                )
            else:
                info = (
                    httpx.get("https://api.github.com/repos/" + repo, timeout=20)
                    .raise_for_status()
                    .json()
                )
                license = (info.get("license") or {}).get("spdx_id")
                require(
                    license in ("MIT", "CC-BY-SA-4.0", "CC-BY-4.0"),
                    "Licence needs manual verification. Catalogue as links only.",
                )
                c.execute("update sources set license=? where id=?", (license, sid))
            data = fetch(repo, sha, set(b.paths), root)
            for p, key in data.items():
                put(c, sid, p, key, sha)
            c.execute(
                "update sources set notice=?,sha=? where id=?", (notice, sha, sid)
            )
            log(c, sid, f"Imported {len(data)} files")
            return True
        except Exception as e:
            c.rollback()
            with db() as audit:
                log(audit, sid, "Failed · " + str(e)[:200])
            raise HTTPException(400, str(e)[:250])


class Export(BaseModel):
    ids: list[int]
    format: str


@app.post("/api/export")
def export(b: Export):
    with db() as c:
        docs = [d for d in records(c) if d["id"] in b.ids]
    require(docs, "Select resources first")
    for d in docs:
        d.pop("heads")
        d.update(
            status=statuses[d["status"]],
            kind=kinds[d["kind"]],
            topics=[topics[i] for i in d["tags"]],
            attribution=(d["repo"] or d["source"]) + " contributors",
            assessment=dict(zip(criteria, d["scores"] or d["suggestion"])),
        )
    data = json.dumps(docs, ensure_ascii=False, indent=2)

    def md(rows):
        return "\n".join(
            f"## {d['title']}\n\n<{d['url']}>\n\n{d['attribution']} · {d['license']} · {d['version']}\n\n{d['kind']} · {d['status']} · {', '.join(d['topics'])}\n\n{d['assessment']}\n"
            for d in rows
        )

    if b.format == "json":
        return Response(data, media_type="application/json")
    if b.format == "md":
        return Response(md(docs), media_type="text/markdown")
    if b.format == "csv":
        out = io.StringIO()
        w = csv.writer(out)
        w.writerow(docs[0])
        for d in docs:
            w.writerow(
                [
                    ("' " if re.match(r"\s*[=+@-]", str(v)) else "") + str(v)
                    for v in d.values()
                ]
            )
        return Response("\ufeff" + out.getvalue(), media_type="text/csv")
    require(b.format == "zip")
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("Resource-Index.json", data)
        for sid in set(d["sid"] for d in docs if d["hash"]):
            src = next(d for d in docs if d["sid"] == sid)
            z.writestr(f"Licenses/{sid}.txt", raw(src["notice"]))
        for i, t in enumerate(topics):
            rows = [d for d in docs if i in d["tags"]]
            if rows:
                folder = f"{i:02}-" + t.replace(" ", "-") + "/"
                z.writestr(folder + "References.md", md(rows))
                for d in rows:
                    if d["hash"] and d["notice"]:
                        z.writestr(
                            folder + d["kind"] + "/" + str(d["id"]) + ".md",
                            raw(d["hash"]),
                        )
    return Response(out.getvalue(), media_type="application/zip")


app.mount("/", StaticFiles(directory="dist", html=True, check_dir=False))
