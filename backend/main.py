from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from admin import MAX_FILE, admin_router
from listings import configure_sqlite
from public import public_router
from store import ROOT, Settings, initialize


def error(status: int, message: str):
    return JSONResponse({"detail": message}, status_code=status)


async def validation_error(request: Request, exc: RequestValidationError):
    messages = {
        "page": "Enter a positive page number.",
        "page_size": "Choose between 1 and 100 posts per page.",
        "q": "Enter a valid search of up to 500 characters.",
        "status": "Choose a valid post status.",
        "username": "Enter your username.",
        "password": "Enter your password.",
        "title": "Use 1 to 180 characters for the title.",
        "body": "Use up to 500,000 characters for the post.",
        "slug": "Use up to 120 lowercase letters, numbers and hyphens for the slug.",
        "cover": "Enter a valid cover image URL.",
        "category": "Use 1 to 36 characters for the category.",
        "excerpt": "Use up to 600 characters for the excerpt.",
        "version": "Missing post version. Refresh and try again.",
        "published_at": "Enter a valid publication date.",
        "name": "Use 1 to 36 characters for the site name.",
        "tagline": "Use up to 180 characters for the tagline.",
        "about": "Use up to 50,000 characters for the About page.",
        "email": "Enter a valid email address.",
    }
    location = exc.errors()[0]["loc"]
    return error(
        422,
        messages.get(location[-1] if location else None, "Check your entries and try again."),
    )


def create_app(config: Settings | None = None):
    cfg = config or Settings.load()
    engine = create_engine(cfg.database_url, pool_pre_ping=True, hide_parameters=True)

    if engine.dialect.name == "sqlite":
        configure_sqlite(engine)

    @asynccontextmanager
    async def lifespan(app):
        try:
            cfg.uploads.mkdir(parents=True, exist_ok=True)
            initialize(engine, cfg.seed)
            yield
        finally:
            engine.dispose()

    def database():
        with Session(engine, expire_on_commit=False) as session:
            yield session

    app = FastAPI(lifespan=lifespan, openapi_url=None)
    app.add_exception_handler(RequestValidationError, validation_error)

    @app.middleware("http")
    async def protect(request: Request, call_next):
        path = request.url.path
        private = path.startswith("/api/admin/")
        if private and request.method not in {"GET", "HEAD", "OPTIONS"}:
            # Check before multipart parsing. SameSite alone permits same-site subdomains.
            origin = request.headers.get("origin")
            expected = cfg.site_url or f"{request.url.scheme}://{request.url.netloc}"
            source = request.headers.get("sec-fetch-site")
            if (origin and origin != expected) or (
                source and source not in ("same-origin", "none")
            ):
                return error(403, "Invalid request origin.")
            if request.method in {"POST", "PUT"}:
                length = request.headers.get("content-length", "")
                if not length.isdecimal():
                    return error(411, "Missing content length.")
                upload = path.rstrip("/") == "/api/admin/upload"
                limit = MAX_FILE + 65536 if upload else 3 * 1024 * 1024
                if int(length) > limit:
                    if upload:
                        return error(413, "Choose an image up to 10 MB.")
                    return error(413, "The request is too large.")
        response = await call_next(request)
        if private:
            response.headers["Cache-Control"] = "no-store"
        elif path.startswith(("/assets/", "/uploads/")) and response.status_code == 200:
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["X-Frame-Options"] = "DENY"
        return response

    app.mount("/uploads", StaticFiles(directory=cfg.uploads, check_dir=False))
    app.mount("/photos", StaticFiles(directory=ROOT / "public" / "photos", check_dir=False))
    app.mount("/assets", StaticFiles(directory=cfg.dist / "assets", check_dir=False))
    app.include_router(admin_router(cfg, database))
    app.include_router(public_router(cfg, database))
    return app


app = create_app()
