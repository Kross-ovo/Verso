import re
from email.utils import format_datetime
from html import escape
from xml.etree.ElementTree import Element, SubElement, tostring

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import FileResponse, HTMLResponse
from pydantic import BaseModel
from sqlalchemy import select, tuple_
from sqlalchemy.orm import Session, defer

from listings import (
    HAN,
    SUMMARY,
    WORD,
    Category,
    PageNumber,
    PageSize,
    PostPage,
    SearchTerm,
    categories,
    page_items,
    read_minutes,
    token_count,
)
from store import Post, PostSummary, PostView, Settings, Site, SiteData, StoredData, as_utc

VISIBLE = Post.status == "published"
PUBLISHED = select(Post).where(VISIBLE).order_by(Post.published_at.desc(), Post.id.desc())


class Featured(PostSummary):
    read_minutes: int


class PublicPage(PostPage):
    featured: list[Featured]


class NextPost(StoredData):
    title: str
    slug: str


class PostDetail(PostView):
    next: NextPost | None = None


class InitialData(BaseModel):
    site: SiteData
    listing: PublicPage | None
    post: PostDetail | None


def initial_data(html: str, data: InitialData) -> str:
    # A literal "<" could end the script tag, even within a JSON string.
    safe = data.model_dump_json().replace("<", "\\u003c")
    tag = f'<script type="application/json" id="journal-data">{safe}</script>'
    return html.replace("</body>", tag + "</body>", 1)


def featured_posts(db: Session) -> list[Featured]:
    query = (
        SUMMARY.add_columns(
            token_count(db, WORD).label("words"), token_count(db, HAN).label("han")
        )
        .where(VISIBLE, Post.featured.is_(True))
        .order_by(Post.published_at.desc(), Post.id.desc())
    )
    return [
        Featured(**row, read_minutes=read_minutes(row["words"], row["han"]))
        for row in db.execute(query).mappings()
    ]


def listing(db: Session, category: str, page: int = 1, page_size: int = 9, q: str = ""):
    visible = VISIBLE & (Post.category == category) if category else VISIBLE
    items, total = page_items(db, visible, Post.published_at, page, page_size, q)
    include_extras = page == 1 and not q
    return PublicPage(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        categories=categories(db, VISIBLE, Post.published_at) if include_extras else [],
        featured=featured_posts(db) if include_extras else [],
    )


def article(db: Session, slug: str) -> PostDetail | None:
    if len(slug) > 120 or not re.fullmatch(r"[a-z0-9-]+", slug):
        return None
    post = db.scalar(PUBLISHED.where(Post.slug == slug))
    if not post:
        return None
    result = PostDetail.model_validate(post)
    # Seek the immediately older post, wrapping to the newest on the final article.
    candidates = (
        PUBLISHED.with_only_columns(Post.title, Post.slug).where(Post.id != post.id).limit(1)
    )
    older = tuple_(Post.published_at, Post.id) < (post.published_at, post.id)
    following = db.execute(candidates.where(older)).first() or db.execute(candidates).first()
    if following:
        result.next = NextPost.model_validate(following)
    return result


def metadata(html: str, site: Site, post: PostDetail | None, base: str) -> str:
    title = f"{post.title} · {site.name}" if post else site.name
    description = (post.excerpt if post else None) or site.tagline
    values = {
        "title": title,
        "description": description,
        "site_name": site.name,
        "type": "article" if post else "website",
    }
    if post:
        values["url"] = f"{base}/posts/{post.slug}"
        if post.cover:
            values["image"] = base + post.cover if post.cover.startswith("/") else post.cover
    tags = [
        f"<title>{escape(title)}</title>",
        f'<meta name="description" content="{escape(description)}">',
        *(
            f'<meta property="og:{key}" content="{escape(value)}">'
            for key, value in values.items()
        ),
    ]
    html = re.sub(
        r"<title>.*?</title>|<meta\s+name=['\"]description['\"][^>]*>",
        "",
        html,
        flags=re.I | re.S,
    )
    return html.replace("</head>", "\n".join(tags) + "</head>", 1)


def public_router(cfg: Settings, database) -> APIRouter:
    router = APIRouter()

    def base(request: Request):
        return cfg.site_url or str(request.base_url).rstrip("/")

    @router.get("/api/site", response_model=SiteData)
    def site(db: Session = Depends(database)):
        return db.get(Site, 1)

    @router.get("/api/posts", response_model=PublicPage)
    def posts(
        page: PageNumber = 1,
        page_size: PageSize = 9,
        category: Category = "",
        q: SearchTerm = "",
        db: Session = Depends(database),
    ):
        return listing(db, category.strip(), page, page_size, q.strip())

    @router.get("/api/posts/{slug}", response_model=PostDetail)
    def one_post(slug: str, db: Session = Depends(database)):
        post = article(db, slug)
        if not post:
            raise HTTPException(404, "Post not found.")
        return post

    @router.get("/feed.xml")
    def feed(request: Request, db: Session = Depends(database)):
        origin = base(request)
        site = db.get(Site, 1)
        root = Element("rss", version="2.0")
        channel = SubElement(root, "channel")
        SubElement(channel, "title").text = site.name
        SubElement(channel, "link").text = origin + "/"
        SubElement(channel, "description").text = site.tagline or site.name
        SubElement(channel, "language").text = "en"
        for post in db.scalars(PUBLISHED.options(defer(Post.body)).limit(30)):
            url = f"{origin}/posts/{post.slug}"
            item = SubElement(channel, "item")
            SubElement(item, "title").text = post.title
            SubElement(item, "link").text = url
            SubElement(item, "guid").text = url
            SubElement(item, "category").text = post.category
            SubElement(item, "pubDate").text = format_datetime(
                as_utc(post.published_at), usegmt=True
            )
            SubElement(item, "description").text = escape(post.excerpt)
        return Response(
            tostring(root, encoding="utf-8", xml_declaration=True),
            media_type="application/rss+xml",
        )

    @router.get("/sitemap.xml")
    def sitemap(request: Request, db: Session = Depends(database)):
        origin = base(request)
        root = Element("urlset", xmlns="http://www.sitemaps.org/schemas/sitemap/0.9")
        for path in ("/", "/archive", "/about"):
            SubElement(SubElement(root, "url"), "loc").text = origin + path
        for slug, updated in db.execute(
            PUBLISHED.with_only_columns(Post.slug, Post.updated_at)
        ):
            item = SubElement(root, "url")
            SubElement(item, "loc").text = f"{origin}/posts/{slug}"
            SubElement(item, "lastmod").text = as_utc(updated).date().isoformat()
        return Response(
            tostring(root, encoding="utf-8", xml_declaration=True), media_type="application/xml"
        )

    @router.get("/{path:path}")
    def page(
        path: str, request: Request, category: Category = "", db: Session = Depends(database)
    ):
        if path.split("/", 1)[0] == "api":
            raise HTTPException(404, "Endpoint not found.")
        index = cfg.dist / "index.html"
        if not index.is_file():
            raise HTTPException(404, "Build the frontend before opening the site.")
        if (
            path
            and path != "index.html"
            and "/" not in path
            and "\\" not in path
            and ":" not in path
        ):
            file = cfg.dist / path
            if file.is_file() and file.resolve().parent == cfg.dist.resolve():
                return FileResponse(file)
        html = index.read_text(encoding="utf-8")
        if path.split("/", 1)[0] == "admin":
            return HTMLResponse(
                html, headers={"X-Robots-Tag": "noindex", "Cache-Control": "no-store"}
            )
        site = db.get(Site, 1)
        route = path.rstrip("/")
        posts = (
            listing(db, category.strip()) if route in ("", "index.html", "archive") else None
        )
        post = article(db, route.removeprefix("posts/")) if route.startswith("posts/") else None
        code = 200 if posts or post or route == "about" else 404
        html = metadata(html, site, post, base(request))
        if post and post.cover:
            preload = f'<link rel="preload" as="image" href="{escape(post.cover)}">'
            html = html.replace("</head>", preload + "</head>", 1)
        data = InitialData(site=site, listing=posts, post=post)
        return HTMLResponse(initial_data(html, data), status_code=code)

    return router
