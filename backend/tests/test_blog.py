import io
import json
from dataclasses import replace
from xml.etree import ElementTree as ET

import pytest
from argon2 import PasswordHasher
from dotenv import dotenv_values
from fastapi.testclient import TestClient
from PIL import Image

import set_password
from main import create_app
from store import Settings

USER = {"username": "editor", "password": "仅供测试"}
PASSWORD_HASH = PasswordHasher(time_cost=1, memory_cost=8192).hash(USER["password"])
SITE = {"name": "间页", "about": "关于", "tagline": "随笔与摄影", "email": ""}
SEED = {
    "title": "春夏",
    "slug": "first",
    "category": "摄影",
    "body": "**正文**",
    "cover": "/photos/first.webp",
    "status": "published",
    "published_at": "2025-06-01T03:15:00+08:00",
}


@pytest.fixture
def config(tmp_path):
    cfg = Settings(
        database_url=f"sqlite:///{tmp_path / 'test.db'}",
        username=USER["username"],
        password_hash=PASSWORD_HASH,
        uploads=tmp_path / "uploads",
        seed=tmp_path,
        dist=tmp_path / "dist",
    )
    cfg.dist.mkdir()
    (cfg.dist / "index.html").write_text(
        '<html><head><title>Blog</title><meta name="description" content="Blog" /></head>'
        "<body></body></html>",
        encoding="utf-8",
    )
    (cfg.seed / "site.json").write_text(json.dumps(SITE), encoding="utf-8")
    (cfg.seed / "seed.json").write_text(json.dumps([SEED]), encoding="utf-8")
    return cfg


@pytest.fixture
def client(config):
    with TestClient(create_app(config)) as client:
        yield client


@pytest.fixture
def editor(client):
    response = client.post("/api/admin/login", json=USER)
    assert response.status_code == 200
    assert "HttpOnly" in response.headers["set-cookie"]
    assert "samesite=strict" in response.headers["set-cookie"].lower()
    return client


def test_auth_and_csrf(client):
    assert client.get("/api/admin/me").status_code == 401
    assert client.get("/api/admin/posts").status_code == 401
    assert client.post("/api/admin/posts", json={"title": "abc"}).status_code == 401
    assert client.put("/api/admin/site", json=SITE).status_code == 401
    assert client.delete("/api/admin/posts/1").status_code == 401
    assert client.post("/api/admin/upload", files={"file": b"bad"}).status_code == 401
    for headers in ({"Origin": "https://evil.test"}, {"Sec-Fetch-Site": "same-site"}):
        assert client.post("/api/admin/login", json=USER, headers=headers).status_code == 403
    response = client.post("/api/admin/login", json={**USER, "password": "wrong"})
    assert response.status_code == 401
    assert client.post(
        "/api/admin/login", json=USER, headers={"Origin": "http://testserver"}
    ).is_success
    me = client.get("/api/admin/me")
    assert me.json() == {"username": "editor"}
    assert me.headers["cache-control"] == "no-store"
    token = client.cookies["journal_session"]
    assert client.post("/api/admin/logout").status_code == 204
    client.cookies.set("journal_session", token)
    assert client.get("/api/admin/me").status_code == 401


def test_throttle(client):
    for _ in range(6):
        response = client.post("/api/admin/login", json={**USER, "password": "wrong"})
        assert response.status_code == 401
    assert client.post("/api/admin/login", json=USER).status_code == 429


def test_secure_proxy_and_rotation(config):
    url = "https://example.test"
    cfg = replace(config, site_url=url)
    with TestClient(create_app(cfg), base_url=url) as client:
        result = client.post("/api/admin/login", json=USER, headers={"Origin": url})
        assert "Secure" in result.headers["set-cookie"]
        assert client.get("/api/admin/me").status_code == 200
        assert url in client.get("/feed.xml").text
        token = client.cookies["journal_session"]
    rotated = replace(cfg, password_hash=PasswordHasher().hash("after"))
    with TestClient(create_app(rotated), base_url=url) as client:
        client.cookies.set("journal_session", token)
        assert client.get("/api/admin/me").status_code == 401


def test_publish_edit_restore(editor):
    seed = editor.get("/api/posts").json()
    assert seed[0]["published_at"] == "2025-05-31T19:15:00Z"
    result = editor.post(
        "/api/admin/posts", json={"title": "草稿", "body": "正文", "featured": True}
    )
    assert result.status_code == 201
    draft = result.json()
    url = f"/api/admin/posts/{draft['id']}"
    path = "/posts/" + draft["slug"]
    assert draft["version"] == 1 and draft["published_at"] is None
    assert editor.get("/api/posts").json() == seed
    assert editor.get("/api" + path).status_code == 404
    assert editor.get(path).status_code == 404
    assert editor.get("/api/admin/posts").json()[0] == draft
    assert editor.delete(url).status_code == 409
    published = editor.put(url, json={**draft, "status": "published"}).json()
    assert published["version"] == 2 and published["published_at"]
    assert editor.get("/api" + path).json() == published
    assert editor.get("/api/posts").json() == [published, *seed]
    assert editor.put(url, json=draft).status_code == 409
    updated = editor.put(url, json={**published, "title": "修改"}).json()
    assert updated["published_at"] == published["published_at"]
    trash = editor.put(url, json={**updated, "status": "trash"}).json()
    assert editor.get("/api/posts").json() == seed
    assert path not in editor.get("/feed.xml").text
    assert path not in editor.get("/sitemap.xml").text
    restore = editor.put(url, json={**trash, "status": "draft"}).json()
    assert restore["status"] == "draft"
    assert editor.put(url, json={**restore, "status": "trash"}).is_success
    assert editor.delete(url).status_code == 204
    assert editor.delete(url).status_code == 404


def test_public_metadata(editor):
    new_site = {**SITE, "name": "新站 & 相册", "email": "editor@example.org"}
    assert editor.put("/api/admin/site", json=new_site).json() == new_site
    assert editor.get("/api/site").json() == new_site
    assert editor.put("/api/admin/site", json={**SITE, "email": "no"}).status_code == 422
    assert "<title>新站 &amp; 相册</title>" in editor.get("/").text
    title = '美术 "</title><script>'
    new = {**SEED, "slug": "second", "title": title}
    assert editor.post("/api/admin/posts", json=new).status_code == 201
    assert editor.post("/api/admin/posts", json=new).status_code == 409
    html = editor.get("/posts/second").text
    assert title not in html
    assert html.count("<title>") == 1
    assert "美术 &quot;&lt;/title&gt;&lt;script&gt;" in html
    assert 'content="http://testserver/photos/first.webp"' in html
    assert editor.get("/api/missing").status_code == 404
    assert editor.get("/missing").status_code == 404
    assert editor.get("/archive").status_code == 200
    assert editor.get("/admin/editor").headers["x-robots-tag"] == "noindex"
    rss = ET.fromstring(editor.get("/feed.xml").content)
    assert rss.findtext("channel/title") == new_site["name"]
    assert rss.findtext("channel/item/title") == title
    urls = ET.fromstring(editor.get("/sitemap.xml").content)
    assert "http://testserver/posts/second" in [n.text for n in urls.findall(".//{*}loc")]


def test_public_page_data(editor):
    editor.post("/api/admin/posts", json={"title": "未公开标题", "body": "私密草稿"})
    body = "</script><script>alert(1)</script>"
    editor.post("/api/admin/posts", json={**SEED, "slug": "test-html", "body": body})
    html = editor.get("/posts/test-html").text
    assert body not in html and "私密草稿" not in html
    assert "journal-data" not in editor.get("/admin").text
    site, posts = json.loads(html.split('id="journal-data">')[1].split("</script>")[0])
    assert site == SITE
    assert posts == editor.get("/api/posts").json()


def test_password_reset_preserves_config(tmp_path, monkeypatch):
    file = tmp_path / ".env"
    file.write_text("ADMIN_USERNAME=someone\nDATABASE_URL=sqlite:///test.db\n")
    password = "test-only-password"
    monkeypatch.setattr(set_password, "ENV_FILE", file)
    monkeypatch.setattr(set_password, "getpass", lambda _: password)
    set_password.main()
    env = dotenv_values(file, interpolate=False)
    assert env["ADMIN_USERNAME"] == "someone"
    assert env["DATABASE_URL"] == "sqlite:///test.db"
    assert PasswordHasher().verify(env["ADMIN_PASSWORD_HASH"], password)
    assert password not in file.read_text()


def test_upload(editor):
    stream = io.BytesIO()
    Image.new("RGBA", (500, 200), color="red").save(stream, format="PNG")
    result = editor.post(
        "/api/admin/upload", files={"file": ("../../x.svg", stream.getvalue())}
    )
    assert result.status_code == 201
    response = editor.get(result.json()["url"])
    assert response.headers["content-type"] == "image/webp"
    with Image.open(io.BytesIO(response.content)) as image:
        assert image.size == (500, 200)
    result = editor.post("/api/admin/upload", files={"file": ("a.jpg", b"<svg></svg>")})
    assert result.status_code == 422


def test_seed_only_once(config):
    with TestClient(create_app(config)) as editor:
        editor.post("/api/admin/login", json=USER)
        [post] = editor.get("/api/posts").json()
        url = f"/api/admin/posts/{post['id']}"
        assert editor.put(url, json={**post, "status": "trash"}).is_success
        assert editor.delete(url).status_code == 204
    with TestClient(create_app(config)) as client:
        assert client.get("/api/posts").json() == []


@pytest.mark.parametrize(
    "invalid",
    [
        {"title": "    "},
        {"slug": "../post"},
        {"slug": "-post"},
        {"status": "published", "body": " "},
        {"cover": "javascript:1"},
        {"body": "abc\x00"},
        {"published_at": "2200-01-01T01:00:00Z"},
    ],
)
def test_invalid_post(editor, invalid):
    response = editor.post("/api/admin/posts", json={"title": "随笔", **invalid})
    assert response.status_code == 422
    assert isinstance(response.json()["detail"], str)
