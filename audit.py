import concurrent.futures
import json
import pathlib
import re

import httpx

repos = [
    "HackTricks-wiki/hacktricks",
    "OWASP/wstg",
    "OWASP/CheatSheetSeries",
    "OWASP/API-Security",
    "swisskyrepo/PayloadsAllTheThings",
    "six2dez/pentest-book",
    "armourinfosec/Offensive-Web-Application-Security",
    "mchlstr/portswigger-web-security-academy",
    "OWASP/www-project-ai-testing-guide",
]
sites = [
    "https://portswigger.net/web-security",
    "https://portswigger.net/burp/documentation/desktop/testing-workflow",
    "https://book.hacktricks.wiki/",
    "https://eligof.github.io/Web-App-Pentesting-Playbook/",
    "https://atlas.mitre.org/",
    "https://genai.owasp.org/",
]


def check(r):
    try:
        with httpx.Client(follow_redirects=True, timeout=30) as c:
            if r.startswith("https"):
                resp = c.get(r)
                print(
                    r,
                    resp.status_code,
                    re.findall("<title[^>]*>(.*?)</title>", resp.text, re.DOTALL)[:1],
                )
                return
            url = "https://api.github.com/repos/" + r
            info = c.get(url).raise_for_status().json()
            tree = c.get(url + "/git/trees/HEAD?recursive=1").raise_for_status().json()
            paths = [i["path"] for i in tree["tree"] if i["type"] == "blob"]
            pathlib.Path("data/" + r.split("/")[1] + ".json").write_text(
                json.dumps([tree["sha"], paths])
            )
            docs = [p for p in paths if p.endswith(".md")]
            print(r, info["license"], tree["truncated"], len(docs), docs[:3])
            for p in [
                p
                for p in paths
                if "/" not in p
                and (p.lower().startswith("license") or p.lower() == "readme.md")
            ]:
                t = c.get(
                    "https://raw.githubusercontent.com/"
                    + r
                    + "/"
                    + tree["sha"]
                    + "/"
                    + p
                ).text
                print(
                    r,
                    p,
                    t[:120] if p.lower() != "readme.md" else "",
                    [
                        line[:220]
                        for line in t.splitlines()
                        if re.search(
                            "license|creativecommons|copyright", line, re.IGNORECASE
                        )
                    ][:5],
                )
    except Exception as e:
        print(r, e)


if __name__ == "__main__":
    pathlib.Path("data").mkdir(exist_ok=True)
    with concurrent.futures.ThreadPoolExecutor(5) as pool:
        list(pool.map(check, repos + sites))
