import os
import shutil
import tempfile
from pathlib import Path

import uvicorn

with tempfile.TemporaryDirectory() as folder:
    os.environ["WORKBENCH_DATA"] = folder
    import sqlite3

    from catalog import digest
    from indexer import db, initialize, put, records, root

    initialize()
    shutil.copytree("data/images", root / "images")
    with sqlite3.connect("data/library.db") as orig, db() as dest:
        orig.backup(dest)
    with db() as c:
        for d in records(c):
            for key in [d["hash"], d["notice"]]:
                if key:
                    (root / "raw").mkdir(exist_ok=True)
                    dest = root / "raw" / key
                    if not dest.exists():
                        shutil.copyfile(Path("data/raw") / key, dest)
        content = (
            b"# Reader test\n\n<script>alert(1)</script>\n\n![image](https://example.org/a.png)\n\n"
            + bytes([96]) * 3
            + b"mermaid\ngraph TD\nA-->B\n"
            + bytes([96]) * 3
        )
        key = digest(content)
        (root / "raw" / key).write_bytes(content)
        put(c, 2, "test.md", key, "test")
    c.close()
    orig.close()
    uvicorn.run("server:app", port=8897, host="127.0.0.1")
