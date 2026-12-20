# Verso

Verso is a personal journal for essays, architecture and photography. The journal pairs English typography with three original illustrations. You can publish with or without a cover. Write in Markdown, organize posts by category and feature selected pieces on the front page.

[Journal](http://127.0.0.1:8000/) · [Admin](http://127.0.0.1:8000/admin) · [Settings](http://127.0.0.1:8000/admin/settings) · [RSS](http://127.0.0.1:8000/feed.xml)

FastAPI serves the React and TypeScript frontend and the API. The application supports PostgreSQL and SQLite.

## Contributing

Anyone can clone the repository. To propose changes, fork it, work on a branch in your fork and open a pull request against `Kross-ovo/Verso` on `main`. Describe the changes and tests, and include screenshots for visual updates. [@Kross-ovo](https://github.com/Kross-ovo) reviews contributions.

```sh
git clone https://github.com/Kross-ovo/Verso.git
cd Verso
git switch -c feature/my-change
```

GitHub Actions checks the build, backend formatting, tests and deployment script. The maintainer deploys manually after merging. Keep credentials, databases, local configuration and uploads out of Git.

## Deploy on Ubuntu

Install Git, Docker Engine and a Docker Compose plugin with support for `up --wait`. Keep a clean checkout of `main` on the server.

```sh
git clone --branch main https://github.com/Kross-ovo/Verso.git /opt/verso
cd /opt/verso
test -f .env || install -m 600 .env.example .env
nano .env
./deploy.sh
```

Run `./deploy.sh` in the same directory for updates. The script locks the deployment and fast-forwards to the remote `main`. It stops on local edits or diverging history. The current container stays up while the new image builds. If the replacement fails to start or fails the health check at `/api/site`, the script attempts to restore the previous image and returns an error. An image rollback cannot undo configuration or database changes.

- Provide a private `.env` with a nonempty `DATABASE_URL`. Use a PostgreSQL URL or set `DATABASE_URL=sqlite:////app/data/journal.db` for a standalone trial. The deployment script leaves `.env` untouched. The default host binding is `127.0.0.1:8000`. Set `APP_PORT` to change the port.
- The default username is `admin`. Sign-in stays disabled until you set `ADMIN_PASSWORD_HASH`. After the first build, run the commands below to write an Argon2 hash to `.env` and redeploy. If editing by hand, single-quote the hash to preserve dollar signs.

```sh
docker run --rm -it --network none --user "$(id -u):$(id -g)" \
  -v "$PWD:/project" -w /project verso:local python backend/set_password.py
./deploy.sh
```

### Uploaded images

Compose mounts `./uploads/` from the server checkout at `/app/uploads/`. With the example installation this is `/opt/verso/uploads/`. An image at `/uploads/example.webp` is served from `/opt/verso/uploads/example.webp`. Only put public files here. Git and the Docker build exclude this directory. The sample photographs remain in `public/photos/`.

On first deployment, `./deploy.sh` creates the directory with the deployer as owner, group 10001 and mode 2770. Existing directories keep their permissions. The app user (UID and GID 10001) must be able to read and write there. Each deployment checks access before starting the replacement container.

When upgrading from the old `verso_uploads` volume, the script briefly stops the previous app after building the new image, copies the files from a read-only mount and checks their contents. It skips identical files. If files with the same name differ, it stops the upgrade and restarts the previous container. Back up both copies, resolve the conflict and run `./deploy.sh` again. The old volume stays intact. A local marker in `.git/verso-uploads-ready` prevents later deployments from importing deleted files again.

Back up `uploads/`, the database and `.env` separately from the code before updating or replacing the checkout. The old volume receives no new uploads. PostgreSQL remains external. Optional SQLite data lives in the `verso_data` volume. Avoid `docker compose down -v` as it removes managed volumes.

Use HTTPS at the reverse proxy, preserve the Host header and set `SITE_URL` to the full public origin. Proxy requests to the local application port and keep the project directory private. Inspect status and logs with `docker compose -p verso ps` and `docker compose -p verso logs --tail 100 app`.

## Writing and reading

- Create a post in Admin. The Markdown toolbar supports headings, emphasis, quotes, lists, inline code, links and images. You can paste images from the clipboard. Preview uses the same layout as the published article.
- Verso preserves indentation, repeated spaces and single line breaks. Four leading spaces count as prose indentation. Use fenced blocks with three backticks on their own lines for multiline code.
- Supply a title and category. Publishing also requires a body. Leave the slug blank to generate one or use lowercase letters, digits and single hyphens. Changing a published slug changes its link.
- Featured posts appear newest first. Each shows its cover or a built-in illustration if the cover is missing or fails to load. Clear all features to open the journal directly on the latest entries. Covers and excerpts are optional. On mobile, use the sliders button at the top of the editor for these settings.
- Press Ctrl+S or ⌘S to save. Saving a published article updates it immediately. Unsaved text can be recovered after reloading the same tab. Conflicting edits in separate windows require reloading the newer version.
- Use the actions menu to move a published post to drafts or trash. Restored posts return as drafts. Permanent deletion requires confirmation in the trash.
- Ctrl+K or ⌘K searches titles, categories, excerpts and bodies. Use the arrow keys and Enter to open a result. Dates use the Asia/Shanghai time zone.
- Edit the name, tagline, contact email and About page in Settings. Leave the email blank to hide the contact link. The tagline appears in page metadata and the feed.

## Data and artwork

On first launch, Verso creates its tables and loads site details and nine fictional first-person pieces from `backend/site.json` and `backend/seed.json`. Edit them in Admin. Subsequent starts preserve changes and deletions. Updating the seed files only affects new installations.

- The journal, archive and search load nine articles at a time. Admin loads twenty. Category filters and search apply to the entire matching collection. Lists contain summaries. Opening an article or editor fetches the full post.
- `GET /api/posts?page=2&page_size=9` accepts `category` and `q`. Page one without a search term also returns categories and featured summaries. `GET /api/posts/{slug}` returns a published post with a link to the next one.
- After signing in, filter `GET /api/admin/posts` with `status` and `q`. The default `all` excludes trash. `GET /api/admin/posts/{id}` returns a complete editable post.
- Both listings return `items`, `total`, `page` and `page_size`. Page numbers start at one and each page allows up to 100 posts.
- The illustrations and generated line patterns live in `src/Print.tsx`. The nine optional images in `public/photos/` were created with ImageGen. See the [artwork notes](docs/art-direction.md). Fontsource supplies self-hosted Newsreader and Inter.
- Outside Docker, uploads go to `uploads/` by default and `UPLOAD_DIR` overrides the path. Static JPEG, PNG, WebP and AVIF images up to 10 MiB and 32 megapixels are re-encoded as WebP. Anyone with an uploaded image URL can view it, even when the post is a draft. Deleting a post keeps images that may be used elsewhere.
- Keep protected backups of the database, uploads and configuration. Rebuild `dist/` as needed.

## Local development

Use Python 3.14, uv and Node.js 24. On Windows, skip the copy step if you already have a configured `.env`. For later starts, double-click `start.cmd`. Press Ctrl+C to stop.

```powershell
Copy-Item -LiteralPath .env.example -Destination .env
uv sync --project backend --frozen
.\backend\.venv\Scripts\python.exe backend\set_password.py
npm.cmd ci
npm.cmd run build
.\start.cmd
```

For PostgreSQL, set `DATABASE_URL` in `.env` before starting. Use `postgresql+psycopg://user:password@host:port/database` and URL-encode special characters in the password. A blank URL selects local SQLite for development. A failed PostgreSQL connection stops startup. Environment variables take precedence over the file.

On Linux or macOS run these commands in the repository root.

```sh
test -f .env || install -m 600 .env.example .env
uv sync --project backend --frozen
backend/.venv/bin/python backend/set_password.py
npm ci
npm run build
backend/.venv/bin/python -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8000
```

Run `npm run dev` separately to start Vite. It proxies API and upload requests to port 8000. Use `npm run build` to regenerate production files.

## Checks

```powershell
.\backend\.venv\Scripts\python.exe -m pytest backend -q
.\backend\.venv\Scripts\ruff.exe check backend
.\backend\.venv\Scripts\ruff.exe format --check backend
npm.cmd run build
npm.cmd run test:e2e
```

The backend and Playwright suites use isolated SQLite databases and temporary upload directories. Playwright starts a test service on port 8041 and uses local Chrome on Windows. Set `$env:CAPTURE="1"` for screenshots in `.review/e2e/`.
