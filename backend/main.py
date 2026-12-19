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
        "page": "页码需为正整数",
        "page_size": "每页文章数需为 1 至 100",
        "q": "搜索内容无效或超过 500 个字符",
        "status": "无效的文章状态",
        "username": "请填写账号",
        "password": "请填写密码",
        "title": "标题需为 1 至 180 个字符",
        "body": "正文不能超过 50 万个字符",
        "slug": "链接只支持小写字母、数字和连接符，最长 120 个字符",
        "cover": "无效的封面地址",
        "category": "分类需为 1 至 36 个字符",
        "excerpt": "摘要不能超过 600 个字符",
        "version": "缺少文章版本，请刷新后重试",
        "published_at": "发布日期无效",
        "name": "站点名称需为 1 至 36 个字符",
        "tagline": "简介不能超过 180 个字符",
        "about": "关于页面不能超过 5 万个字符",
        "email": "邮箱地址格式不正确",
    }
    location = exc.errors()[0]["loc"]
    return error(422, messages.get(location[-1] if location else None, "提交的内容有误"))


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
                return error(403, "请求来源无效")
            if request.method in {"POST", "PUT"}:
                length = request.headers.get("content-length", "")
                if not length.isdecimal():
                    return error(411, "缺少请求长度")
                upload = path.rstrip("/") == "/api/admin/upload"
                limit = MAX_FILE + 65536 if upload else 3 * 1024 * 1024
                if int(length) > limit:
                    return error(413, "图片大小需在 10 MB 以内" if upload else "内容过长")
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
