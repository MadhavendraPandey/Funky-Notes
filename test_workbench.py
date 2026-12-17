import io
import json
import zipfile

import pytest
from fastapi.testclient import TestClient

import indexer as ix
import server as app
from catalog import digest


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(ix, "root", tmp_path)
    monkeypatch.setattr(app, "root", tmp_path)
    ix.initialize()
    (tmp_path / "raw").mkdir()
    with ix.db() as c:
        sid = ix.register(
            c, "Testing", "https://github.com/owner/book", "owner/book", "MIT"
        )
        key = store(
            "# Example\n## How to test\nA phrase to find inside the body of this note."
        )
        notice = store("MIT License")
        c.execute("update sources set notice=?", (notice,))
        for p in ["one.md", "two.md"]:
            ix.put(c, sid, p, key, "a" * 40, ts=[6])
    return TestClient(
        app.app, base_url="http://localhost", headers={"x-workbench": "1"}
    )


def store(t):
    key = digest(t.encode())
    (ix.root / "raw" / key).write_bytes(t.encode())
    return key


def test_search_and_similarity(client):
    assert (
        len(
            client.get("/api/state", params={"q": '"phrase to find" SSRF'}).json()[
                "docs"
            ]
        )
        == 2
    )
    assert client.get("/api/state").json()["pairs"] == [[1, 2]]
    assert client.get("/api/doc/1").json()["related"][0]["label"] == "Identical"
    a = store("a b c d e f g h i j k l m n o p")
    b = store("a b c d e f g h i j k l m n o q")
    d = client.get("/api/doc/1").json()
    assert ix.overlap(dict(d, hash=a), dict(d, hash=b))["label"] == "Near-identical"


def test_review_rescan(client):
    changes = dict(status=1, kind=4, tags=[11, 12], scores=ix.weights)
    assert client.post("/api/review", json=dict(ids=[1, 2], **changes)).is_success
    with ix.db() as c:
        ix.put(c, 1, "one.md", store("# New version"), "b" * 40)
    ix.initialize()
    result = client.get("/api/state", params={"q": '"cross site scripting"'}).json()[
        "docs"
    ]
    assert len(result) == 2 and all(
        all(d[k] == v for k, v in changes.items()) for d in result
    )
    assert (
        client.post("/api/review", json=dict(ids=[1, 9999], status=8)).status_code
        == 400
    )
    assert client.get("/api/doc/1").json()["status"] == 1


def test_export(client):
    for fmt in ["md", "json", "csv", "zip"]:
        r = client.post("/api/export", json=dict(ids=[1], format=fmt))
        assert r.is_success
        if fmt == "zip":
            z = zipfile.ZipFile(io.BytesIO(r.content))
            assert "06-SSRF/Testing methodology/1.md" in z.namelist()
            assert z.read("Licenses/1.txt") == b"MIT License"
            assert json.loads(z.read("Resource-Index.json"))[0]["version"] == "a" * 40
        else:
            assert "one.md" in r.text


def test_security(client):
    for url in [
        "http://bad.com",
        "https://127.0.0.1",
        "https://localhost",
        "file:///C:/",
        "https://example.org@bad.org",
    ]:
        assert (
            client.post("/api/source", json=dict(name="test", url=url)).status_code
            == 400
        )
    for p in ["../x.md", "C:/x.md", "x\\y.md", "a/../../b.md", "/bad.md", "x.py"]:
        assert not app.valid_path(p)
    assert (
        client.post("/api/toggle/1", headers={"origin": "https://bad.com"}).status_code
        == 403
    )
    assert (
        client.post("/api/review", json=dict(ids=[1], scores=[101] * 7)).status_code
        == 400
    )


def test_links_and_toggle(client):
    assert client.post(
        "/api/source", json=dict(name="Reference", url="https://example.org")
    ).is_success
    assert client.post("/api/toggle/1").is_success
    assert len(client.get("/api/state").json()["docs"]) == 1
    assert client.post("/api/toggle/1").is_success
    assert len(client.get("/api/state").json()["docs"]) == 3


def test_failed_scan(client, monkeypatch):
    def fail(*args, **kwargs):
        raise OSError("offline")

    monkeypatch.setattr(app.httpx, "get", fail)
    assert client.post("/api/scan/1", json={}).status_code == 400
    data = client.get("/api/state").json()
    assert len(data["docs"]) == 2 and "offline" in data["logs"][0]["message"]
