import concurrent.futures
import hashlib
import json
import re
import time
from pathlib import Path
from urllib.parse import quote

import httpx

from audit import repos

topics = [
    "General web security methodology",
    "Access control, IDOR and BOLA",
    "Authentication and session management",
    "API discovery, BFLA and mass assignment",
    "JWT vulnerabilities",
    "OAuth 2.0 security",
    "SSRF",
    "Path traversal",
    "OS command injection",
    "SQL injection",
    "NoSQL injection",
    "Cross-site scripting",
    "Server-side parameter pollution",
    "MCP server security",
    "Threat modelling",
    "Offensive testing workflow",
]
patterns = [
    "testing framework|testing methodology|attack surface|information gathering|web security testing|testing guide",
    "access control|idor|bola|authorization|privilege escalation|insecure direct object",
    "authenticat|session|password|cookie",
    "api security|api testing|api discovery|bfla|mass assignment|function level|object property|inventory management|rest security|graphql",
    "jwt|json web token",
    "oauth|openid connect",
    "ssrf|server side request forgery",
    "path traversal|directory traversal",
    "command injection|shell injection",
    r"\bsql injection|\bsqli",
    "nosql|mongo(db)? injection",
    "xss|cross site scripting",
    "parameter pollution|sspp",
    r"\bmcp\b|model context protocol",
    "threat model|identify ai threats",
    "workflow|burp suite|testing framework|entry points|execution paths|penetration testing|reconnaissance",
]


def tags(t):
    return [
        i
        for i, p in enumerate(patterns)
        if re.search(p, re.sub(r"[-_/]+", " ", t.lower()))
    ]


names = [
    "HackTricks",
    "OWASP WSTG",
    "OWASP Cheat Sheets",
    "OWASP API Security",
    "PayloadsAllTheThings",
    "Pentest Book",
    "Armour Infosec",
    "Academy lab notes",
    "OWASP AI Testing Guide",
]
licenses = [
    "CC BY-NC 4.0",
    "CC BY-SA 4.0",
    "CC BY-SA 4.0",
    "CC BY-SA 4.0",
    "MIT",
    "",
    "CC BY 4.0",
    "",
    "CC BY-SA 4.0",
]
files = [
    "src/LICENSE.md",
    "LICENSE",
    "LICENSE.md",
    "LICENSE",
    "LICENSE",
    "",
    "LICENSE",
    "",
    "LICENSE.md",
]
external = [
    (
        "Web Security Academy",
        "PortSwigger training and interactive vulnerability labs",
        [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
        6,
    ),
    (
        "Burp testing workflow",
        "PortSwigger desktop testing workflow documentation",
        [15, 0],
        10,
    ),
    ("HackTricks book", "Technical reference for penetration testing", [0, 15], 4),
    (
        "Web App Pentesting Playbook",
        "Web application testing steps and checklists",
        [0, 15],
        5,
    ),
    ("MITRE ATLAS", "Threat knowledge base for AI systems", [14], 0),
    (
        "OWASP GenAI",
        "Generative AI application and agent security guidance",
        [13, 14],
        11,
    ),
]


def select(i, p):
    if not p.endswith(".md") or "readme.md" == p.lower():
        return False
    if i == 3:
        return p.startswith("editions/2023/en/0xa")
    if i == 8:
        return p.startswith("Document/content/2.") or "3.1_AI_Application" in p
    if i == 1:
        return (
            p.startswith("document/")
            and not p.endswith("/README.md")
            and bool(
                tags(p.split("/")[-1])
                or re.search("Authenti|Authoriz|Session_Management|API_Testing", p)
            )
        )
    if i == 2:
        return p.startswith("cheatsheets/") and bool(tags(p))
    if i == 4:
        return p.endswith("/README.md") and bool(tags(p))
    if i == 6:
        return (
            bool(tags(p.split("/")[-1]))
            and p.count("/") <= 2
            and "lab" not in p.lower()
        )
    return False


def digest(b):
    return hashlib.sha256(b).hexdigest()


def fetch(repo, sha, paths, root):
    def one(p):
        for attempt in range(3):
            try:
                with client.stream(
                    "GET", f"https://raw.githubusercontent.com/{repo}/{sha}/{quote(p)}"
                ) as r:
                    r.raise_for_status()
                    buf = bytearray()
                    for chunk in r.iter_bytes():
                        buf.extend(chunk)
                        if len(buf) > 1500000:
                            raise ValueError("File too large")
                buf.decode()
                key = digest(buf)
                dest = root / "raw" / key
                dest.parent.mkdir(parents=True, exist_ok=True)
                try:
                    with dest.open("xb") as out:
                        out.write(buf)
                except FileExistsError:
                    if digest(dest.read_bytes()) != key:
                        raise ValueError("Corrupt cache")
                return p, key
            except Exception:
                if attempt == 2:
                    raise
                time.sleep(1)

    with (
        httpx.Client(timeout=30) as client,
        concurrent.futures.ThreadPoolExecutor(6) as pool,
    ):
        return dict(pool.map(one, paths))


if __name__ == "__main__":
    root = Path("data")
    for i, r in enumerate(repos):
        sha, paths = json.loads((root / (r.split("/")[1] + ".json")).read_text())
        docs = [p for p in paths if select(i, p)]
        if docs:
            if sha != json.loads(Path("sources.lock.json").read_text())[r][0]:
                print("Revision needs review in the source manager", r)
                continue
            print(r, len(docs), flush=True)
            try:
                items = fetch(r, sha, docs + [files[i]], root)
                (root / f"seed{i}.json").write_text(json.dumps([sha, items]))
            except Exception as e:
                print(e)
