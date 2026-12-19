"""Shared projections and listing queries. List rows never include the Markdown body."""

import re
from typing import Annotated

from fastapi import Query
from pydantic import BaseModel
from sqlalchemy import Engine, event, func, or_, select
from sqlalchemy.orm import Session

from store import Post, PostSummary

PageNumber = Annotated[int, Query(ge=1, le=2_147_483_647)]
PageSize = Annotated[int, Query(ge=1, le=100)]
SearchTerm = Annotated[str, Query(max_length=500, pattern=r"^[^\x00]*$")]
Category = Annotated[str, Query(max_length=36, pattern=r"^[^\x00]*$")]

SUMMARY = select(*(getattr(Post, field) for field in PostSummary.model_fields))

# Keep the token rules in sync with readTime in src/model.ts.
WORD = r"[A-Za-z0-9À-ÖØ-öø-ÿ]+(?:['’-][A-Za-z0-9À-ÖØ-öø-ÿ]+)*"
HAN = "[\u3400-\u4dbf\u4e00-\u9fff]"


class PostPage(BaseModel):
    items: list[PostSummary]
    total: int
    page: int
    page_size: int
    categories: list[str]


def configure_sqlite(engine: Engine) -> None:
    # SQLite's built-in lower() is ASCII-only and it has no regexp_count().
    @event.listens_for(engine, "connect")
    def register(connection, _):
        connection.create_function("verso_lower", 1, str.lower, deterministic=True)
        connection.create_function(
            "regexp_count",
            2,
            lambda s, pattern: len(re.findall(pattern, s)),
            deterministic=True,
        )


def token_count(db: Session, pattern: str):
    if db.get_bind().dialect.name == "sqlite":
        return func.regexp_count(Post.body, pattern)
    # Use code point ranges regardless of locale. regexp_matches also works before PG 15.
    matches = func.regexp_matches(Post.body.collate("C"), pattern, "g")
    return select(func.count()).select_from(matches).scalar_subquery()


def read_minutes(words: int, han: int) -> int:
    # Add the fractions of a minute before rounding up, even for bilingual articles.
    per_minute = 220 * 350
    return max(1, (words * 350 + han * 220 + per_minute - 1) // per_minute)


def matching(db: Session, q: str):
    columns = (Post.title, Post.category, Post.excerpt, Post.body)
    if db.get_bind().dialect.name == "sqlite":
        return or_(*(func.instr(func.verso_lower(c), q.lower()) > 0 for c in columns))
    return or_(*(c.icontains(q, autoescape=True) for c in columns))


def categories(db: Session, visible, date) -> list[str]:
    # Keep the most recent row per category, including its id as a stable tiebreaker.
    ranked = (
        select(
            Post.category,
            date.label("recent"),
            Post.id,
            func.row_number()
            .over(partition_by=Post.category, order_by=(date.desc(), Post.id.desc()))
            .label("rank"),
        )
        .where(visible)
        .subquery()
    )
    return list(
        db.scalars(
            select(ranked.c.category)
            .where(ranked.c.rank == 1)
            .order_by(ranked.c.recent.desc(), ranked.c.id.desc())
        )
    )


def page_items(db: Session, visible, date, page: int, page_size: int, q: str):
    if q:
        visible = visible & matching(db, q)
    total = db.scalar(select(func.count()).select_from(Post).where(visible))
    query = (
        SUMMARY.where(visible)
        .order_by(date.desc(), Post.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    return db.execute(query).mappings().all(), total
