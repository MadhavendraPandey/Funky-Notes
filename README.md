# Fieldnotes | Web security resource workbench

A local reading and curation tool for authorized web and API security research. The default workspace is single-user. No account, AI service, client telemetry or cloud database is required.

## Launch on Windows

Double-click **start.cmd** in this directory, then visit [the dashboard](http://127.0.0.1:8787). Keep its console open. Ctrl+C stops the server. If the port is already in use, check for an existing instance first.

Tested with Windows, Python 3.13.14 including SQLite FTS5, Node 24.16 and Microsoft Edge. Use Python 3.12 or 3.13 and Node 24 with npm on PATH for a clean installation. The workspace includes built assets and a populated data directory. The script uses an existing Python environment when compatible, creates a local virtual environment if dependencies are missing, builds missing frontend assets and restores an empty library from the pinned manifest. First installation or restoration requires internet access. Normal reading, search, review, comparison and export run offline.

For explicit setup or rebuilding after editing code, run in PowerShell from this folder.

~~~powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
npm.cmd ci --ignore-scripts
npm.cmd run build
.\start.cmd
~~~

Alternatively, after setup, run the server directly with another loopback port.

~~~powershell
.\.venv\Scripts\python.exe -m uvicorn server:app --host 127.0.0.1 --port 8788
~~~

## Implementation plan and architecture

1. Check repository trees, licences and source relevance. Separate link-only records from permitted content. Pin the selected paths and commits.
2. Store original bytes by SHA-256 and build an SQLite index with separate review fields. Detect similar resources without deleting any.
3. Serve a React and TypeScript workstation from one FastAPI process. Build the client with Vite and Tailwind CSS.
4. Exercise the API and browser, check provenance, restore behaviour and startup, and document the limits of the collection.

| Component | Responsibility |
| --- | --- |
| audit.py | Inspect GitHub repository metadata, trees and licence files plus the six external site responses. Writes tree snapshots under data. |
| catalog.py | Topic signals, curated path selection, HTTPS downloads at immutable Git commits and raw storage. |
| sources.lock.json, bootstrap.py | Reproducible selection of paths, commit IDs and Markdown hashes. Restore by running python bootstrap.py in a fresh checkout, then python images.py. |
| indexer.py | SQLite schema, FTS5, topic and classification rules, overlap, assessment suggestions and initial import. |
| images.py | Optional offline cache of referenced local OWASP PNG and JPEG diagrams at matching revisions. |
| server.py | Same-origin API, import transactions, exports and static assets. |
| main.tsx, reader.tsx, style.css | Dashboard, library, comparison, review, sources, export, Markdown reader and display preferences. |

The live importer uses GitHub's Git tree API and commit-pinned raw files. It avoids checking out untrusted repositories or invoking repository scripts. Only public GitHub repositories are supported for Markdown import. Other HTTPS sources can be registered as references.

## Verified collection

Checked 11 December 2026. All nine repositories returned complete recursive trees. All six reference sites returned HTTP 200. Each original URL and full Git commit is available in document metadata. Counts below describe the delivered database.

| Source and sampled location | Revision | Local Markdown | Link records | Licence or restriction |
| --- | --- | ---: | ---: | --- |
| [HackTricks](https://github.com/HackTricks-wiki/hacktricks) · src/pentesting-web | 673c56bc46 | 0 | 15 | [CC BY-NC 4.0 with third-party exceptions](https://github.com/HackTricks-wiki/hacktricks/blob/673c56bc46/src/LICENSE.md), references only |
| [OWASP WSTG](https://github.com/OWASP/wstg) · document | 7e86209852 | 62 | 0 | CC BY-SA 4.0 |
| [OWASP Cheat Sheet Series](https://github.com/OWASP/CheatSheetSeries) · cheatsheets | fd05f032bd | 32 | 0 | CC BY-SA 4.0 |
| [OWASP API Security](https://github.com/OWASP/API-Security) · editions/2023/en | 33cea37b2f | 10 | 0 | CC BY-SA 4.0 |
| [PayloadsAllTheThings](https://github.com/swisskyrepo/PayloadsAllTheThings) · topic README files | e404f83fa7 | 13 | 0 | MIT, Swissky |
| [Pentest Book](https://github.com/six2dez/pentest-book) · enumeration/web and webservices | db8bc98865 | 0 | 11 | No verified reuse grant |
| [Armour Infosec](https://github.com/armourinfosec/Offensive-Web-Application-Security) · topic folders | a9ba8b342c | 101 | 0 | CC BY 4.0, Armour Infosec |
| [Academy lab notes](https://github.com/mchlstr/portswigger-web-security-academy) · numbered lab folders | 6811cd01c8 | 0 | 10 | No verified reuse grant |
| [OWASP AI Testing Guide](https://github.com/OWASP/www-project-ai-testing-guide) · Document/content | 006e4e9ee0 | 5 | 0 | CC BY-SA 4.0 |

Six additional link records cover [Web Security Academy](https://portswigger.net/web-security), [Burp workflow](https://portswigger.net/burp/documentation/desktop/testing-workflow), [HackTricks](https://book.hacktricks.wiki/), [Web App Pentesting Playbook](https://eligof.github.io/Web-App-Pentesting-Playbook/), [MITRE ATLAS](https://atlas.mitre.org/) and [OWASP GenAI](https://genai.owasp.org/). These are original short descriptions and links.

One selected Armour Infosec file, Injection/OS-Command-Injection/Command-Injection-Payload.md, returned Windows read error 22 and was skipped. A deprecated OWASP Access Control pointer was intentionally omitted. The restore manifest excludes both. 37 referenced OWASP images were cached. The delivered collection has 223 full documents and 42 links. The dashboard counts links as resources. Multiple tags per document mean totals overlap.

| ID | Topic | Local documents |
| --- | --- | ---: |
| 00 | General web methodology | 14 |
| 01 | Access control, IDOR, BOLA | 35 |
| 02 | Authentication and sessions | 81 |
| 03 | API discovery, BFLA, mass assignment | 30 |
| 04 | JWT | 14 |
| 05 | OAuth | 12 |
| 06 | SSRF | 12 |
| 07 | Path traversal | 7 |
| 08 | OS command injection | 9 |
| 09 | SQL injection | 15 |
| 10 | NoSQL injection | 4 |
| 11 | Cross-site scripting | 20 |
| 12 | Server-side parameter pollution | 3 |
| 13 | MCP security | 1 |
| 14 | Threat modelling | 10 |
| 15 | Offensive testing workflow | 15 |

## Workflow

- Use **/** for search, **[** for the sidebar and **Esc** to leave search or dismiss export. Search uses FTS5 prefix matching with AND between terms. Put phrases in double quotes for consecutive tokens. BM25 weights title, headings, body and metadata at 10, 4, 1 and 3. Select multiple sources, a topic, purpose or review status. Click a column heading to sort and again to reverse it.
- **Topic explorer** has a separate hash route for each topic. Group by purpose, source or review. Missing coverage checks for non-excluded theory, methodology, playbook, checklist, lab and remediation records. A link may count toward a category. Inspect its source before relying on coverage.
- Open a document to read and score it. Use the list icon for headings and Enter to cycle through in-document matches. The progress bar follows the reading pane. Links to indexed paths at the same commit open locally. Others may leave the app. Use Original for images and formatting unavailable offline.
- **Compare** uses two or three checked rows or the document selectors. Drag the bottom-right handle of a resizable pane. Enable sync to scroll proportionally or display heading lists. A link-only record has no body for comparison.
- **Curation** starts at the next unreviewed record. Set any of nine decisions, edit the primary purpose, save topic changes or change the assessment. Use Next unreviewed to continue. Both Keep decisions count as selected. Row checkboxes are temporary, independent of saved decisions. Excluding a record retains its bytes, index entry and review history's latest state.
- **Sources** registers public HTTPS references or GitHub owner/repository URLs. Scan reads the current tree. Check the licence, select individual files or Select indexed, then confirm rights to import. The scanned commit must still match. A change to a previously stored licence blocks updates. New repositories need a recognized MIT, CC BY 4.0 or CC BY-SA 4.0 licence. Disabling a source removes it from active results and can be reversed. No ordinary action erases originals.
- **Export** supports checked rows, saved Keep decisions, current results or the active index. For a topic collection open that topic and choose Current results. Markdown, CSV and JSON include source links, assessment data and decisions. ZIP adds originals under numbered topics and classifications, a JSON index, licence texts and per-topic references. Keep the notices and index with the documents. Original Markdown remains unmodified. Relative assets and internal paths may require the upstream repository. Treat exported Markdown as untrusted.

## Assessment and overlap

A tilde marks suggested scores. Read the text and verify prerequisites, accuracy, interpretation and safe confirmation yourself. Suggestions are signals for triage. Link-only records start unscored.

| Signal | Points | Rule |
| --- | ---: | --- |
| Methodology | 25 | Five points each for steps, attack surface, hypotheses or prerequisites, interpreting results and verification |
| Technical depth | 20 | Four each for standards or issue IDs, references, mechanisms, limitations and request detail |
| Techniques | 20 | Four each for methods, alternatives, vectors, test scenarios and tools |
| Examples | 15 | Three per fenced example or example/scenario mention, capped |
| Source | 10 | Ten for listed OWASP projects, six for other curated repositories, zero for new sources |
| Organization | 5 | One per extracted heading up to five |
| Relevance | 5 | Five for an assigned topic, including fallback general methodology |

Inspect signals in indexer.py for the expressions. Defaults consider heading text and code fences for classification, plus titles, paths, headings and introductory text for topic tags. Link classifications rely on metadata. Manual overrides survive same-path imports. These are approximate, especially for short notes and mixed-purpose guides.

Exact duplicates share SHA-256. Near matches use the Sørensen–Dice percentage over unique lowercased four-word sequences. The review threshold is 65%. Heading overlap applies Dice to normalized heading sets. Shared topics with different purposes suggest complementary material, and matching purposes suggest different explanations. No exact or near-duplicate pairs crossed the threshold in the original index. These are lexical measures, so paraphrases can be missed. All-pairs matching suits a modest local collection.

## Reliability, storage and limitations

- Keep the loopback bind. There is no multi-user authentication. Host and origin checks, a custom mutation header, a content security policy, Markdown sanitization and a separate sandboxed Mermaid frame limit exposure. Code examples are displayed only. Do not execute downloaded content.
- Raw data lives under data/raw by hash, images under data/images and the SQLite database under data/library.db. Stop the app and back up the entire data directory together. Source code and sources.lock.json can restore initial documents, but cannot recreate personal decisions.
- Pulls fetch selected UTF-8 Markdown up to 1.5 MB each, with at most 300 paths per request. Database changes are transactional. Unreferenced cached files may remain after failures. Check Sources for recent import logs. GitHub rate limits or an offline connection can block scans. Disabling sources and review changes work offline.
- Source checks compare Git HEAD. A partial import updates the source revision, while each document retains its individual revision. Upstream renames create new paths. Removed paths and old decisions are retained for manual review. Indexed timestamps indicate local changes. Per-file upstream dates are not collected.
- Images are limited to cached matching revisions. Remote images, inline HTML, SVG assets and embedded executable content are suppressed. Mermaid is rendered locally on demand and may take several seconds on first use. Complex diagrams and repository-specific Markdown extensions can fall back to the original.
- This is a collection of technical references for authorized environments. Check each upstream licence and third-party notices before redistribution.

## Tests

Run from the project directory after building and populating the library. The Edge tests use the bundled snapshot IDs and a separate temporary database on port 8897. They assume the original sources are active.

~~~powershell
python -m pytest -q
npm.cmd test
~~~

The backend suite covers phrase search, overlap, review persistence across re-import, rollback, exports, input validation, source switching and failed scans. Browser tests cover navigation, comparison, persistent review, download, script suppression, Mermaid, mobile layouts, offline images and bulk review. The build can emit harmless Rollup module-directive warnings from Lucide. Starlette may warn about its test client dependency.
