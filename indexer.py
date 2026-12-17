import datetime
import functools
import json
import os
import re
import sqlite3
from pathlib import Path
from urllib.parse import quote

from audit import sites
from catalog import external, files, licenses, names, repos, tags, topics

root = Path(os.getenv("WORKBENCH_DATA", "data"))
root.mkdir(exist_ok=True)
statuses = [
    "Unreviewed",
    "Keep — Primary",
    "Keep — Supplementary",
    "Needs Customization",
    "Merge Candidate",
    "Duplicate",
    "Outdated",
    "Irrelevant",
    "Excluded",
]
kinds = [
    "Essential theory",
    "Internal working mechanisms",
    "Testing methodology",
    "Vulnerability playbook",
    "Technique reference",
    "Testing checklist",
    "Practical lab",
    "Source-code analysis",
    "Remediation",
    "Research paper",
    "Tool documentation",
    "Supplementary material",
]
criteria = [
    "Testing methodology",
    "Depth and accuracy indicators",
    "Technique coverage",
    "Practical examples",
    "Source credibility",
    "Organization",
    "Curriculum relevance",
]
weights = [25, 20, 20, 15, 10, 5, 5]


def db():
    c = sqlite3.connect(root / "library.db", timeout=20)
    c.row_factory = sqlite3.Row
    return c


def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")


def raw(key):
    return (root / "raw" / key).read_bytes().decode() if key else ""


def initialize():
    with db() as c:
        c.executescript("""
        pragma journal_mode=WAL;
        create table if not exists sources(id integer primary key,name text,url text unique,repo text,license text,notice text default '',enabled int default 1,sha text default '',sync text default 'Registered',checked text default '');
        create table if not exists docs(id integer primary key,sid int,path text,data text,review text default '{}',unique(sid,path));
        create table if not exists logs(stamp text,sid int,message text);
        create table if not exists images(repo text,version text,path text,key text,primary key(repo,version,path));
        create virtual table if not exists search using fts5(title,headings,body,metadata);
        """)


def log(c, sid, msg):
    c.execute("insert into logs values(?,?,?)", (now(), sid, msg))
    c.execute("update sources set sync=?,checked=? where id=?", (msg, now(), sid))


def register(c, name, url, repo="", lic="Links only"):
    c.execute(
        "insert or ignore into sources(name,url,repo,license) values(?,?,?,?)",
        (name, url, repo, lic),
    )
    return c.execute("select id from sources where url=?", (url,)).fetchone()[0]


def classify(title, heads, t):
    evidence = (title + " " + " ".join(heads[:25])).lower()
    tests = [
        ("checklist", 5),
        ("lab solution|walkthrough|lab:", 6),
        ("source code analysis|code review", 7),
        ("how to test|test objectives|testing for|testing methodology", 2),
        ("cheat sheet|prevention|mitigation strategies|defense", 8),
        ("attack scenario|exploitation|step.by.step", 3),
        ("how .* works|internals", 1),
        ("installation|usage|command.line", 10),
        ("abstract.*introduction", 9),
        ("payload|bypass|technique|syntax", 4),
        ("overview|introduction|what is", 0),
    ]
    return next(
        (k for p, k in tests if re.search(p, evidence)), 4 if chr(96) * 3 in t else 11
    )


signals = [
    [
        "how to test|steps|methodology",
        "endpoint|input|entry point|surface",
        "hypothes|assum|prerequis|objective",
        "response|interpret|expected",
        "confirm|verify|validat",
    ],
    [
        "rfc |cwe-|cve-",
        "references|bibliography",
        "protocol|mechanism|architecture",
        "limit|constraint|exception",
        "request|header|parameter",
    ],
    [
        "technique|method",
        "alternative|variant",
        "bypass|vector",
        "test case|scenario",
        "manual|automated",
    ],
]


def score(t, heads, ts, repo):
    return [
        *[
            n * sum(bool(re.search(p, t, re.IGNORECASE)) for p in group)
            for n, group in zip([5, 4, 4], signals)
        ],
        min(
            15,
            3
            * (
                t.count(chr(96) * 3) // 2
                + len(re.findall("example|scenario", t, re.IGNORECASE))
            ),
        ),
        10
        if repo in repos and repo.startswith("OWASP/")
        else 6
        if repo in repos
        else 0,
        min(5, len(heads)),
        5 if ts else 0,
    ]


def records(c, q="", enabled=True):
    match = re.findall(r'"([^"]+)"|(\w+)', q)
    expr = " AND ".join(
        '"' + (a or b) + '"' + ("" if a else "*")
        for a, b in match[:20]
        if re.search(r"\w", a or b)
    )
    sql = "select d.*,s.name source,s.license,s.repo,s.notice"
    if expr:
        sql += ",snippet(search,-1,'⟪','⟫','…',22) excerpt"
    sql += " from docs d join sources s on s.id=d.sid "
    if expr:
        sql += "join search on search.rowid=d.id "
    sql += " where " + ("s.enabled=1" if enabled else "1")
    sql += (
        " and search match ? order by bm25(search,10,4,1,3)"
        if expr
        else " order by d.id desc"
    )
    for row in c.execute(sql, (expr,) if expr else ()):
        d = dict(row)
        yield unpack(d)


def unpack(d):
    data = json.loads(d.pop("data"))
    review = json.loads(d.pop("review"))
    return {**d, **data, **review}


def refresh(c, id):
    d = unpack(
        dict(
            c.execute(
                "select d.*,s.name source from docs d join sources s on s.id=d.sid where d.id=?",
                (id,),
            ).fetchone()
        )
    )
    meta = " ".join(
        [d["source"], d["path"], kinds[d["kind"]]] + [topics[i] for i in d["tags"]]
    )
    c.execute("delete from search where rowid=?", (id,))
    c.execute(
        "insert into search(rowid,title,headings,body,metadata) values(?,?,?,?,?)",
        (
            id,
            d["title"],
            " ".join(d["heads"]),
            raw(d["hash"]) or d["description"],
            meta,
        ),
    )


def put(
    c, sid, p, key="", sha="", title="", description="", ts=None, kind=None, url=""
):
    s = c.execute("select * from sources where id=?", (sid,)).fetchone()
    t = raw(key)
    clean = re.sub(r"(?ms)^\x60{3}.*?^\x60{3}[^\n]*", "", t)
    heads = re.findall(r"^#{1,6}[ \t]+(.+)", clean, re.MULTILINE)
    title = title or next(
        iter(re.findall(r"^# (.+)", clean, re.MULTILINE)),
        heads[0] if heads else Path(p).stem.replace("-", " "),
    )
    title = re.sub(r"[*#\x60]", "", title).strip()[:200]
    if ts is None:
        ts = tags(title + " " + p + " " + " ".join(heads[:6]))
        if s["repo"] == repos[3]:
            ts = sorted(set(ts + [3]))
        if s["repo"] == repos[8]:
            ts = sorted(set(ts + [14]))
        if not ts:
            ts = tags(t[:900]) or [0]
    k = classify(title, heads, t) if kind is None else kind
    url = url or (s["url"] + "/blob/" + sha + "/" + quote(p) if sha else s["url"])
    prev = c.execute(
        "select data from docs where sid=? and path=?", (sid, p)
    ).fetchone()
    old = json.loads(prev[0]) if prev else {}
    data = dict(
        title=title,
        url=url,
        hash=key,
        version=sha,
        words=len(t.split()),
        updated=old["updated"] if old.get("hash") == key else now(),
        heads=heads,
        description=description,
        suggestion=score(t, heads, ts, s["repo"]) if key else [0] * 7,
        kind=k,
        tags=ts,
        status=0,
        scores=None,
    )
    id = c.execute(
        "insert into docs(sid,path,data) values(?,?,?) on conflict(sid,path) do update set data=excluded.data returning id",
        (sid, p, json.dumps(data)),
    ).fetchone()[0]
    refresh(c, id)
    return id


def seed():
    initialize()
    with db() as c:
        for i, r in enumerate(repos):
            url = "https://github.com/" + r
            sid = register(c, names[i], url, r, licenses[i] or "Links only")
            if c.execute("select sha from sources where id=?", (sid,)).fetchone()[0]:
                continue
            if i in [0, 5, 7]:
                sha, paths = json.loads(
                    (root / (r.split("/")[1] + ".json")).read_text()
                )
                seen = set()
                for p in paths:
                    if (
                        not p.endswith(".md")
                        or not p.startswith(("src/pentesting-web/", "enumeration/web"))
                        and i != 7
                    ):
                        continue
                    ts = tags(p)
                    if not ts or ts[0] in seen:
                        continue
                    seen.add(ts[0])
                    put(
                        c,
                        sid,
                        p,
                        "",
                        sha,
                        names[i] + " · " + topics[ts[0]],
                        "External reference · " + p,
                        ts,
                        6 if i == 7 else 4,
                    )
                msg = "Links only"
            else:
                manifest = root / f"seed{i}.json"
                if not manifest.exists():
                    log(c, sid, "Download missing")
                    continue
                sha, items = json.loads(manifest.read_text())
                c.execute(
                    "update sources set notice=? where id=?", (items.pop(files[i]), sid)
                )
                for p, key in items.items():
                    try:
                        body = raw(key)
                    except OSError:
                        log(c, sid, "Unreadable · " + p)
                        continue
                    if "DEPRECATED" not in body[:100] and len(body.split()) >= 60:
                        put(c, sid, p, key, sha)
                msg = "Indexed"
            c.execute("update sources set sha=? where id=?", (sha, sid))
            log(c, sid, msg)
        for url, (title, desc, ts, k) in zip(sites, external):
            sid = register(c, title, url)
            put(c, sid, "", title=title, description=desc, ts=ts, kind=k)
            log(c, sid, "Links only")


@functools.lru_cache(512)
def shingles(key):
    w = re.findall(r"\w+", raw(key).lower())
    return {hash(tuple(w[i : i + 4])) for i in range(len(w) - 3)}


def overlap(a, b):
    def ratio(x, y):
        return round(200 * len(x & y) / max(1, len(x) + len(y)), 1)

    same = a["hash"] and a["hash"] == b["hash"]
    n = 100 if same else ratio(shingles(a["hash"]), shingles(b["hash"]))

    def h(d):
        return {re.sub(r"\W", "", x.lower()) for x in d["heads"]}

    heading = ratio(h(a), h(b))
    common = sorted(set(a["tags"]) & set(b["tags"]))
    label = (
        "Identical"
        if same
        else "Near-identical"
        if n >= 65
        else ("Complementary" if a["kind"] != b["kind"] else "Different explanations")
        if common
        else "Distinct"
    )
    return dict(
        a=a["id"], b=b["id"], percent=n, heading=heading, common=common, label=label
    )


@functools.lru_cache(4)
def duplicates(keys):
    result = []
    for i, (a, x) in enumerate(keys):
        for b, y in keys[:i]:
            if x == y or 200 * len(shingles(x) & shingles(y)) >= 65 * max(
                1, len(shingles(x)) + len(shingles(y))
            ):
                result.append([a, b])
    return result


if __name__ == "__main__":
    seed()
    with db() as c:
        ds = list(records(c))
        print(
            len(ds), [sum(i in d["tags"] for d in ds if d["hash"]) for i in range(16)]
        )
        print(
            [
                (s["name"], sum(d["sid"] == s["id"] for d in ds))
                for s in c.execute("select * from sources")
            ]
        )
        print(duplicates(tuple((d["id"], d["hash"]) for d in ds if d["hash"])))
