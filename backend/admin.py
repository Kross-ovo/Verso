import hashlib
import io
import secrets
from collections import deque
from datetime import timedelta
from threading import Lock
from time import monotonic
from typing import Annotated, Literal

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import APIRouter, Depends, HTTPException, Path, Request, Response
from PIL import Image, ImageOps
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from sqlalchemy.orm.exc import StaleDataError
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile

from listings import PageNumber, PageSize, PostPage, SearchTerm, categories, page_items
from store import (
    Login,
    Post,
    PostData,
    PostEdit,
    PostView,
    Settings,
    Site,
    SiteData,
    as_utc,
    now,
)

COOKIE = "journal_session"
SESSION_AGE = 12 * 60 * 60
MAX_FILE = 10 * 1024 * 1024
CONFLICT = "This post has changed in another window. Refresh and try again."


class AdminPage(PostPage):
    counts: dict[str, int]


class Credentials(BaseModel):
    username: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=1, max_length=512)


class LoginThrottle:
    """Cap failed attempts per address and bound total password work for this process."""

    def __init__(self):
        self.attempts = deque()
        self.lock = Lock()

    def check(self, address: str):
        with self.lock:
            t = monotonic()
            while self.attempts and self.attempts[0][0] < t - 60:
                self.attempts.popleft()
            if len(self.attempts) >= 40 or sum(ip == address for _, ip in self.attempts) >= 6:
                raise HTTPException(
                    429,
                    "Too many attempts. Try again in a minute.",
                    headers={"Retry-After": "60"},
                )
            self.attempts.append((t, address))

    def clear(self, address: str):
        with self.lock:
            self.attempts = deque(pair for pair in self.attempts if pair[1] != address)


def save_image(file: UploadFile, cfg: Settings) -> str:
    if not file.size or file.size > MAX_FILE:
        raise HTTPException(413, "Choose an image up to 10 MB.")
    try:
        with Image.open(file.file, formats=("JPEG", "PNG", "WEBP", "AVIF")) as source:
            if source.width * source.height > 32_000_000 or getattr(
                source, "is_animated", False
            ):
                raise HTTPException(422, "Choose a still image up to 32 megapixels.")
            # Decode and re-encode instead of serving arbitrary bytes or camera metadata.
            source.thumbnail((2560, 2560), Image.Resampling.LANCZOS)
            image = ImageOps.exif_transpose(source)
            image = image.convert("RGBA" if image.has_transparency_data else "RGB")
            output = io.BytesIO()
            image.save(output, format="WEBP", quality=89)
    except (OSError, SyntaxError, ValueError, Image.DecompressionBombError) as exc:
        raise HTTPException(422, "Choose a valid JPG, PNG, WebP or AVIF image.") from exc
    filename = secrets.token_hex(16) + ".webp"
    (cfg.uploads / filename).write_bytes(output.getbuffer())
    return f"/uploads/{filename}"


def save_post(db: Session, data: PostData, post: Post) -> Post:
    if data.status == "published" and not data.body.strip():
        raise HTTPException(422, "Add some text before publishing.")
    old_slug = post.slug
    old_date = post.published_at
    for name, value in data.model_dump(exclude={"version"}).items():
        setattr(post, name, value)
    post.slug = post.slug or old_slug or secrets.token_hex(6)
    post.updated_at = now()
    if "published_at" not in data.model_fields_set:
        post.published_at = old_date
    if post.status == "published" and not post.published_at:
        post.published_at = post.updated_at
    if post.published_at and as_utc(post.published_at) > post.updated_at:
        raise HTTPException(422, "The publication date cannot be in the future.")
    db.add(post)
    try:
        db.commit()
    except IntegrityError as exc:
        raise HTTPException(409, "Another post already uses this slug.") from exc
    except StaleDataError as exc:
        raise HTTPException(409, CONFLICT) from exc
    return post


def admin_router(cfg: Settings, database) -> APIRouter:
    public = APIRouter(prefix="/api/admin")
    throttle = LoginThrottle()
    hasher = PasswordHasher()

    def digest(token: str) -> str:
        # Rotating the configured credentials also invalidates outstanding sessions.
        key = f"{cfg.username}\0{cfg.password_hash}\0{token}".encode()
        return hashlib.sha256(key).hexdigest()

    def authenticated(request: Request, db: Session = Depends(database)):
        token = request.cookies.get(COOKIE)
        login = db.get(Login, digest(token)) if token and cfg.password_hash else None
        if not login or as_utc(login.expires) <= now():
            raise HTTPException(401, "Please sign in again.")
        return login

    private = APIRouter(dependencies=[Depends(authenticated)])

    @public.post("/login")
    def login(
        creds: Credentials,
        request: Request,
        response: Response,
        db: Session = Depends(database),
    ):
        if not cfg.password_hash:
            raise HTTPException(503, "Set an admin password before signing in.")
        address = request.client.host if request.client else "unknown"
        throttle.check(address)
        try:
            verified = hasher.verify(cfg.password_hash, creds.password)
        except (VerificationError, InvalidHashError):
            verified = False
        if not verified or creds.username != cfg.username:
            raise HTTPException(401, "Incorrect username or password.")
        throttle.clear(address)
        token = secrets.token_urlsafe(32)
        old = digest(request.cookies.get(COOKIE, ""))
        db.execute(delete(Login).where((Login.expires <= now()) | (Login.digest == old)))
        db.add(Login(digest=digest(token), expires=now() + timedelta(seconds=SESSION_AGE)))
        db.commit()
        response.set_cookie(
            COOKIE,
            token,
            max_age=SESSION_AGE,
            path="/api/admin",
            secure=request.url.scheme == "https" or cfg.site_url.startswith("https://"),
            httponly=True,
            samesite="strict",
        )
        return {"username": cfg.username}

    @private.get("/me")
    def me():
        return {"username": cfg.username}

    @private.post("/logout", status_code=204)
    def logout(
        response: Response,
        login: Login = Depends(authenticated),
        db: Session = Depends(database),
    ):
        db.delete(login)
        db.commit()
        response.delete_cookie(COOKIE, path="/api/admin")

    @private.get("/posts", response_model=AdminPage)
    def all_posts(
        page: PageNumber = 1,
        page_size: PageSize = 20,
        status: Literal["all", "published", "draft", "trash"] = "all",
        q: SearchTerm = "",
        db: Session = Depends(database),
    ):
        active = Post.status != "trash"
        visible = active if status == "all" else Post.status == status
        items, total = page_items(db, visible, Post.updated_at, page, page_size, q.strip())
        counts = {"published": 0, "draft": 0, "trash": 0}
        counts.update(db.execute(select(Post.status, func.count()).group_by(Post.status)).all())
        counts["all"] = counts["published"] + counts["draft"]
        return AdminPage(
            items=items,
            total=total,
            page=page,
            page_size=page_size,
            counts=counts,
            categories=categories(db, active, Post.updated_at),
        )

    @private.get("/posts/{post_id}", response_model=PostView)
    def post_detail(
        post_id: Annotated[int, Path(ge=1, le=2_147_483_647)], db: Session = Depends(database)
    ):
        post = db.get(Post, post_id)
        if not post:
            raise HTTPException(404, "Post not found.")
        return post

    @private.post("/posts", response_model=PostView, status_code=201)
    def create(data: PostData, db: Session = Depends(database)):
        return save_post(db, data, Post())

    @private.put("/posts/{post_id}", response_model=PostView)
    def edit(post_id: int, data: PostEdit, db: Session = Depends(database)):
        post = db.get(Post, post_id)
        if not post:
            raise HTTPException(404, "Post not found.")
        if post.version != data.version:
            raise HTTPException(409, CONFLICT)
        return save_post(db, data, post)

    @private.delete("/posts/{post_id}", status_code=204)
    def remove(post_id: int, db: Session = Depends(database)):
        post = db.get(Post, post_id)
        if not post:
            raise HTTPException(404, "Post not found.")
        if post.status != "trash":
            raise HTTPException(409, "Move this post to the trash before deleting it.")
        db.delete(post)
        try:
            db.commit()
        except StaleDataError as exc:
            raise HTTPException(409, CONFLICT) from exc

    @private.put("/site", response_model=SiteData)
    def update_site(data: SiteData, db: Session = Depends(database)):
        db.merge(Site(id=1, **data.model_dump()))
        db.commit()
        return data

    @private.post("/upload", status_code=201)
    async def upload(request: Request):
        async with request.form(max_files=1, max_fields=1) as form:
            file = form.get("file")
            if not isinstance(file, UploadFile):
                raise HTTPException(422, "Choose an image.")
            return {"url": await run_in_threadpool(save_image, file, cfg)}

    public.include_router(private)
    return public
