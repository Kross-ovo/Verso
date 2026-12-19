import io
import json
from dataclasses import replace
from xml.etree import ElementTree as ET

import pytest
from argon2 import PasswordHasher
from dotenv import dotenv_values
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import Engine, event

import set_password
from main import create_app
from store import Settings

USER = {"username": "editor", "password": "test-only"}
PASSWORD_HASH = PasswordHasher(time_cost=1, memory_cost=8192).hash(USER["password"])
SITE = {"name": "Verso", "about": "About", "tagline": "Essays and photography", "email": ""}
SEED = {
    "title": "Spring and Summer",
    "slug": "first",
    "category": "Photography",
    "body": "**Article body**",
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
    assert client.get("/api/admin/posts/1").status_code == 401
    assert client.post("/api/admin/posts", json={"title": "abc"}).status_code == 401
    assert client.put("/api/admin/site", json=SITE).status_code == 401
    assert client.delete("/api/admin/posts/1").status_code == 401
    assert client.post("/api/admin/upload", files={"file": b"bad"}).status_code == 401
    for headers in ({"Origin": "https://evil.test"}, {"Sec-Fetch-Site": "same-site"}):
        assert client.post("/api/admin/login", json=USER, headers=headers).status_code == 403
    response = client.post("/api/admin/login", json={**USER, "password": "wrong"})
    assert response.status_code == 401
    assert response.json()["detail"] == "Incorrect username or password."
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


def summary(post):
    return {key: value for key, value in post.items() if key != "body"}


def initial(html):
    return json.loads(html.split('id="journal-data">')[1].split("</script>")[0])


def test_publish_edit_restore(editor):
    seed = editor.get("/api/posts").json()
    assert seed["items"][0]["published_at"] == "2025-05-31T19:15:00Z"
    result = editor.post(
        "/api/admin/posts", json={"title": "Draft", "body": "Article body", "featured": True}
    )
    assert result.status_code == 201
    draft = result.json()
    assert draft["category"] == "Essays"
    url = f"/api/admin/posts/{draft['id']}"
    path = "/posts/" + draft["slug"]
    assert draft["version"] == 1 and draft["published_at"] is None
    assert editor.get("/api/posts").json() == seed
    assert editor.get("/api" + path).status_code == 404
    assert editor.get(path).status_code == 404
    assert editor.get("/api/admin/posts").json()["items"][0] == summary(draft)
    assert editor.get(url).json() == draft
    assert editor.delete(url).status_code == 409
    published = editor.put(url, json={**draft, "status": "published"}).json()
    assert published["version"] == 2 and published["published_at"]
    assert editor.get("/api" + path).json() == {
        **published,
        "next": {"title": SEED["title"], "slug": SEED["slug"]},
    }
    assert editor.get("/api/posts").json()["items"] == [summary(published), *seed["items"]]
    assert editor.put(url, json=draft).status_code == 409
    updated = editor.put(url, json={**published, "title": "Edited"}).json()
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
    new_site = {**SITE, "name": "Journal & Albums", "email": "editor@example.org"}
    assert editor.put("/api/admin/site", json=new_site).json() == new_site
    assert editor.get("/api/site").json() == new_site
    assert editor.put("/api/admin/site", json={**SITE, "email": "no"}).status_code == 422
    assert "<title>Journal &amp; Albums</title>" in editor.get("/").text
    title = 'Art "</title><script>'
    new = {**SEED, "slug": "second", "title": title}
    assert editor.post("/api/admin/posts", json=new).status_code == 201
    assert editor.post("/api/admin/posts", json=new).status_code == 409
    html = editor.get("/posts/second").text
    assert title not in html
    assert html.count("<title>") == 1
    assert '<link rel="preload" as="image" href="/photos/first.webp">' in html
    assert "Art &quot;&lt;/title&gt;&lt;script&gt;" in html
    assert 'content="http://testserver/photos/first.webp"' in html
    assert editor.get("/api/missing").status_code == 404
    assert editor.get("/missing").status_code == 404
    assert editor.get("/archive").status_code == 200
    assert editor.get("/admin/editor").headers["x-robots-tag"] == "noindex"
    rss = ET.fromstring(editor.get("/feed.xml").content)
    assert rss.findtext("channel/title") == new_site["name"]
    assert rss.findtext("channel/language") == "en"
    assert rss.findtext("channel/item/title") == title
    urls = ET.fromstring(editor.get("/sitemap.xml").content)
    assert "http://testserver/posts/second" in [n.text for n in urls.findall(".//{*}loc")]


def test_public_page_data(editor):
    editor.post(
        "/api/admin/posts", json={"title": "Unpublished title", "body": "Private draft"}
    )
    body = "</script><script>alert(1)</script>"
    editor.post("/api/admin/posts", json={**SEED, "slug": "test-html", "body": body})
    html = editor.get("/posts/test-html").text
    assert body not in html and "Private draft" not in html
    assert "journal-data" not in editor.get("/admin").text
    assert initial(html) == {
        "site": SITE,
        "listing": None,
        "post": editor.get("/api/posts/test-html").json(),
    }
    assert initial(html)["post"]["body"] == body
    assert SEED["body"] not in html
    assert initial(editor.get("/about").text) == {"site": SITE, "listing": None, "post": None}
    public = editor.get("/api/posts").json()
    for path in ("/", "/archive"):
        html = editor.get(path).text
        assert initial(html) == {"site": SITE, "listing": public, "post": None}
        assert (
            SEED["body"] not in html
            and "Unpublished title" not in html
            and "Private draft" not in html
        )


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
        post = editor.get("/api/admin/posts/1").json()
        url = f"/api/admin/posts/{post['id']}"
        assert editor.put(url, json={**post, "status": "trash"}).is_success
        assert editor.delete(url).status_code == 204
    with TestClient(create_app(config)) as client:
        empty = client.get("/api/posts").json()
        assert (
            empty["total"] == 0
            and empty["items"] == empty["featured"] == empty["categories"] == []
        )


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
    response = editor.post("/api/admin/posts", json={"title": "Essays", **invalid})
    assert response.status_code == 422
    assert isinstance(response.json()["detail"], str)


def test_mixed_language_reading_time(config):
    half_and_half = "can’t well-lit " * 55 + "\u5b57" * 175
    bodies = ["\u5b57" * 350, "\u5b57" * 351, half_and_half, half_and_half + " café"]
    posts = [
        {**SEED, "slug": f"read-{i}", "featured": True, "body": body}
        for i, body in enumerate(bodies)
    ]
    (config.seed / "seed.json").write_text(json.dumps(posts), encoding="utf-8")
    with TestClient(create_app(config)) as client:
        featured = client.get("/api/posts").json()["featured"]
        assert {p["slug"]: p["read_minutes"] for p in featured} == {
            "read-0": 1,
            "read-1": 2,
            "read-2": 1,
            "read-3": 2,
        }


def test_paging_categories_and_navigation(config):
    # Tied dates must still give stable pagination, category order and adjacent links.
    posts = [
        {
            **SEED,
            "slug": f"entry-{i}",
            "title": f"Post {i}",
            "category": ("Tea", "Sea", "Hills")[i % 3],
            "featured": i in (0, 9),
            "body": ("word \n" * 220) + ("extra" if i else ""),
        }
        for i in range(10)
    ]
    (config.seed / "seed.json").write_text(json.dumps(posts), encoding="utf-8")
    with TestClient(create_app(config)) as client:
        queries = []

        def record(conn, cursor, statement, parameters, context, executemany):
            if statement.startswith("SELECT"):
                queries.append(statement)

        event.listen(Engine, "before_cursor_execute", record)
        try:
            first = client.get("/api/posts").json()
        finally:
            event.remove(Engine, "before_cursor_execute", record)
        assert len(queries) <= 4
        assert all(
            "posts.body" not in sql.replace("regexp_count(posts.body, ?)", "")
            for sql in queries
        )
        assert first["total"] == 10
        assert first["page"] == 1 and first["page_size"] == 9
        assert [post["slug"] for post in first["items"]] == [
            f"entry-{i}" for i in range(9, 0, -1)
        ]
        assert first["categories"] == ["Tea", "Hills", "Sea"]
        assert [(p["slug"], p["read_minutes"]) for p in first["featured"]] == [
            ("entry-9", 2),
            ("entry-0", 1),
        ]
        assert all("body" not in p for p in first["items"] + first["featured"])
        home = client.get("/").text
        assert initial(home)["listing"] == first
        assert 'rel="preload" as="image"' not in home
        last = client.get("/api/posts?page=2").json()
        assert last["total"] == 10 and last["page"] == 2
        assert [post["slug"] for post in last["items"]] == ["entry-0"]
        assert last["featured"] == last["categories"] == []
        assert client.get("/api/posts?page=3").json()["items"] == []
        filtered = client.get("/api/posts", params={"category": "Sea"}).json()
        assert filtered["total"] == 3
        assert [post["slug"] for post in filtered["items"]] == ["entry-7", "entry-4", "entry-1"]
        assert filtered["featured"] == first["featured"]
        assert filtered["categories"] == first["categories"]
        for path in ("/", "/archive"):
            data = initial(client.get(path, params={"category": "Sea"}).text)
            assert data["listing"] == filtered and data["post"] is None
        for i in (9, 1, 0):
            post = client.get(f"/api/posts/entry-{i}").json()
            following = posts[(i - 1) % 10]
            assert post["next"] == {"slug": following["slug"], "title": following["title"]}


def test_search_and_admin_filters(editor):
    assert editor.get("/api/posts/first").json()["next"] is None
    created = {}
    for status, category in [
        ("published", "Travel"),
        ("draft", "Plans"),
        ("trash", "Discarded"),
    ]:
        data = {
            **SEED,
            "status": status,
            "category": category,
            "slug": status,
            "title": "Text Héllo",
            "excerpt": "City notes",
            "body": "A secret 80%_A/B",
            "featured": True,
        }
        response = editor.post("/api/admin/posts", json=data)
        assert response.status_code == 201
        created[status] = response.json()
    for term in ("  HÉLLO ", "City", "Trav", "secret", "%", "_", "%_a/b"):
        results = editor.get("/api/posts", params={"q": term}).json()
        assert results["items"] == [summary(created["published"])]
        assert results["total"] == 1
        assert results["featured"] == results["categories"] == []
    params = {"q": "secret", "category": "Photography"}
    assert editor.get("/api/posts", params=params).json()["total"] == 0
    assert editor.get("/api/posts").json()["categories"] == ["Travel", "Photography"]
    assert editor.get("/api/posts/first").json()["next"]["slug"] == "published"
    assert (
        editor.get("/api/posts/draft").status_code
        == editor.get("/api/posts/trash").status_code
        == 404
    )
    counts = {"published": 2, "draft": 1, "trash": 1, "all": 3}
    admin = editor.get("/api/admin/posts").json()
    assert admin["page_size"] == 20 and admin["counts"] == counts
    assert [post["slug"] for post in admin["items"]] == ["draft", "published", "first"]
    assert admin["categories"] == ["Plans", "Travel", "Photography"]
    for status, post in created.items():
        result = editor.get("/api/admin/posts", params={"status": status, "q": "%_a/b"}).json()
        assert result["counts"] == counts and result["categories"] == admin["categories"]
        assert result["items"] == [summary(post)] and result["total"] == 1
        detail = editor.get(f"/api/admin/posts/{post['id']}")
        assert detail.json() == post and detail.headers["cache-control"] == "no-store"
    second = editor.get("/api/admin/posts?page=2&page_size=1&q=secret").json()
    assert second["total"] == 2 and second["page"] == 2 and second["page_size"] == 1
    assert second["items"] == [summary(created["published"])]
    assert editor.get("/api/admin/posts/999999").status_code == 404


def test_page_validation(editor):
    for prefix in ("/api/posts", "/api/admin/posts"):
        for params in (
            {"page": 0},
            {"page": "invalid"},
            {"page": 2**64},
            {"page_size": -1},
            {"page_size": 101},
            {"q": "s" * 501},
            {"q": "\x00"},
        ):
            assert editor.get(prefix, params=params).status_code == 422
    assert editor.get("/api/posts", params={"category": "c" * 37}).status_code == 422
    assert editor.get("/api/admin/posts?status=hidden").status_code == 422
    assert editor.get(f"/api/admin/posts/{2**64}").status_code == 422
