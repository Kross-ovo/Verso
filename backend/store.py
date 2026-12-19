import re
from dataclasses import dataclass
from datetime import UTC, datetime
from os import environ
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

from dotenv import dotenv_values
from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    TypeAdapter,
    field_validator,
)
from sqlalchemy import DateTime, Engine, Text, select
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent


@dataclass(frozen=True)
class Settings:
    database_url: str
    username: str
    password_hash: str
    site_url: str = ""
    uploads: Path = ROOT / "uploads"
    dist: Path = ROOT / "dist"
    seed: Path = HERE

    @classmethod
    def load(cls):
        env = {**dotenv_values(ROOT / ".env", interpolate=False), **environ}
        url = env.get("DATABASE_URL") or f"sqlite:///{HERE / 'journal.db'}"
        if url.startswith("postgresql://"):
            url = "postgresql+psycopg://" + url.removeprefix("postgresql://")
        return cls(
            database_url=url,
            username=env.get("ADMIN_USERNAME") or "admin",
            password_hash=env.get("ADMIN_PASSWORD_HASH") or "",
            site_url=(env.get("SITE_URL") or "").rstrip("/"),
            uploads=ROOT / (env.get("UPLOAD_DIR") or "uploads"),
        )


def now() -> datetime:
    return datetime.now(UTC)


def as_utc(value: datetime) -> datetime:
    # SQLite drops tzinfo when reading a DateTime. All stored values use UTC.
    return value.astimezone(UTC) if value.tzinfo else value.replace(tzinfo=UTC)


class Base(DeclarativeBase):
    pass


class Site(Base):
    __tablename__ = "site"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str]
    tagline: Mapped[str]
    about: Mapped[str] = mapped_column(Text)
    email: Mapped[str]


class Post(Base):
    __tablename__ = "posts"

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str]
    slug: Mapped[str] = mapped_column(unique=True)
    excerpt: Mapped[str]
    body: Mapped[str] = mapped_column(Text)
    cover: Mapped[str]
    category: Mapped[str]
    featured: Mapped[bool]
    status: Mapped[str]
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    version: Mapped[int] = mapped_column(nullable=False)
    __mapper_args__ = {"version_id_col": version}
    __table_args__ = {"sqlite_autoincrement": True}


class Login(Base):
    __tablename__ = "admin_sessions"

    digest: Mapped[str] = mapped_column(primary_key=True)
    expires: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class StoredData(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    @field_validator("*")
    @classmethod
    def valid_text(cls, value):
        # Avoid characters PostgreSQL or feed readers would reject.
        if isinstance(value, str) and re.search(
            r"[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]", value
        ):
            raise ValueError("The text contains an invalid control character.")
        return value


class SiteData(StoredData):
    model_config = ConfigDict(str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=36)
    tagline: str = Field(max_length=180)
    about: str = Field(max_length=50000)
    email: str = Field(default="", max_length=254, pattern=r"^(?:[^\s@]+@[^\s@]+\.[^\s@]+)?$")


class PostFields(StoredData):
    title: str = Field(min_length=1, max_length=180)
    slug: str = Field(default="", max_length=120, pattern=r"^(?:[a-z0-9]+(?:-[a-z0-9]+)*)?$")
    excerpt: str = Field(default="", max_length=600)
    cover: str = Field(default="", max_length=2048)
    category: str = Field(default="Essays", min_length=1, max_length=36)
    featured: bool = False
    status: Literal["draft", "published", "trash"] = "draft"
    published_at: datetime | None = None

    @field_validator("title", "category", "slug", "excerpt", "cover", mode="before")
    @classmethod
    def clean(cls, text):
        return text.strip() if isinstance(text, str) else text

    @field_validator("cover")
    @classmethod
    def safe_image(cls, value: str) -> str:
        if not value:
            return value
        parsed = urlsplit(value)
        if parsed.scheme in ("https", "http") and parsed.hostname:
            return value
        if (
            value.startswith(("/photos/", "/uploads/"))
            and ".." not in value
            and "\\" not in value
        ):
            return value
        raise ValueError("Enter a valid cover image URL.")

    @field_validator("published_at")
    @classmethod
    def normalize_date(cls, value: datetime | None) -> datetime | None:
        return as_utc(value) if value else None


class PostData(PostFields):
    body: str = Field(default="", max_length=500000)


class PostEdit(PostData):
    version: int = Field(ge=1)


class PostSummary(PostFields):
    version: int = Field(ge=1)
    id: int
    updated_at: datetime

    @field_validator("updated_at")
    @classmethod
    def normalize_updated(cls, value: datetime) -> datetime:
        return as_utc(value)


class PostView(PostSummary):
    body: str


def initialize(engine: Engine, seed: Path) -> None:
    Base.metadata.create_all(engine)
    with Session(engine) as session, session.begin():
        # The singleton also records initialization, even after the last post is removed.
        if session.get(Site, 1) is not None:
            return
        site = SiteData.model_validate_json((seed / "site.json").read_bytes())
        session.add(Site(id=1, **site.model_dump()))
        if session.scalar(select(Post.id).limit(1)) is None:
            posts = TypeAdapter(list[PostData]).validate_json((seed / "seed.json").read_bytes())
            for post in posts:
                if not post.slug or not post.published_at:
                    raise ValueError("Each sample post needs a slug and a publication date.")
                session.add(Post(**post.model_dump(), updated_at=post.published_at))
