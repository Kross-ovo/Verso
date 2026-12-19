"""Serve the compiled blog against a fresh, isolated SQLite database."""

import os
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from time import sleep

import uvicorn
from argon2 import PasswordHasher

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / "backend"))
os.environ["DATABASE_URL"] = "sqlite://"

from main import create_app
from store import Settings

if __name__ == "__main__":
    if not (root / "dist/index.html").is_file():
        raise SystemExit("First run npm run build")
    (root / ".review").mkdir(exist_ok=True)
    with TemporaryDirectory(prefix="e2e-", dir=root / ".review") as temp:
        folder = Path(temp)
        config = Settings(
            database_url=f"sqlite:///{(folder / 'test.db').as_posix()}",
            uploads=folder / "uploads",
            username="editor",
            password_hash=PasswordHasher().hash("playwright-test"),
        )
        server = uvicorn.Server(
            uvicorn.Config(
                create_app(config), host="127.0.0.1", port=8041, log_level="warning"
            )
        )

        def wait_for_playwright():
            while not server.started:
                sleep(0.05)
            print("ready", flush=True)
            sys.stdin.read(1)
            server.should_exit = True

        Thread(target=wait_for_playwright, daemon=True).start()
        server.run()
