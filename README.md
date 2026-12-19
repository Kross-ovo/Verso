# Verso

Verso 是为随笔和摄影作品设计的中文个人博客。用 Markdown 写作，按分类整理文章，挑选几篇放在首页。FastAPI 同时提供页面和接口，前端采用 React、TypeScript 和 Vite。支持 PostgreSQL 和 SQLite。

[阅读](http://127.0.0.1:8000/) · [文章管理](http://127.0.0.1:8000/admin) · [站点设置](http://127.0.0.1:8000/admin/settings) · [RSS](http://127.0.0.1:8000/feed.xml)

## 参与开发

任何人都可以克隆仓库。准备贡献代码时，请先 Fork，在自己的分支开发，然后向 `Kross-ovo/Verso` 的 `main` 提交 Pull Request。请描述改动和测试结果，界面变更可附截图。维护者 [@Kross-ovo](https://github.com/Kross-ovo) 负责审核。

```sh
git clone https://github.com/Kross-ovo/Verso.git
cd Verso
git switch -c feature/my-change
```

GitHub Actions 会检查构建、代码格式和测试。合并后由服务器维护者手动部署。请勿提交本地配置、数据库、密钥或上传文件。

## Ubuntu 部署

安装 Git、Docker Engine 和支持 `up --wait` 的 Docker Compose 插件。在服务器的独立目录保留一份干净的 `main` 工作副本。

```sh
git clone --branch main https://github.com/Kross-ovo/Verso.git /opt/verso
cd /opt/verso
test -f .env || install -m 600 .env.example .env
nano .env
./deploy.sh
```

之后更新只需在同一目录运行 `./deploy.sh`。脚本会锁定本次部署，只允许快进到远程 `main`，遇到本地修改或分叉会停止。它先构建镜像，再替换容器并检查 `/api/site`。构建失败时旧容器继续服务。启动失败时会尝试用上一次运行的镜像恢复，仍返回失败状态。镜像回退无法撤销配置或数据库变更。

- 部署必须提供 `.env` 和非空 `DATABASE_URL`。填写 PostgreSQL 连接地址，或明确设置 `DATABASE_URL=sqlite:////app/data/journal.db` 试用独立的 SQLite 卷。脚本不会创建或改写 `.env`。容器默认监听宿主机 `127.0.0.1:8000`，可用 `APP_PORT` 更改端口。
- 默认后台账号为 `admin`。未设置 `ADMIN_PASSWORD_HASH` 时后台登录关闭。请把服务器配置留在服务器上。
- 在服务器上设置或修改管理员密码，可在首次构建后执行下面的命令。它将 Argon2 哈希写入当前项目的 `.env`。重新部署后生效。手工填写哈希时请用单引号包裹，保留其中的 `$`。

```sh
docker run --rm -it --network none --user "$(id -u):$(id -g)" \
  -v "$PWD:/project" -w /project verso:local python backend/set_password.py
./deploy.sh
```

- Compose 将上传图片和可选的 SQLite 库分别保存在 `verso_uploads` 和 `verso_data` 卷。使用外部 PostgreSQL 时需另行备份该库。更新前备份数据库、图片和 `.env`，避免运行 `docker compose down -v`。
- 对外提供服务时，在反向代理上配置 HTTPS，保留请求 Host，并将 `SITE_URL` 配为完整源地址。代理转发至本机应用端口，避免公开项目目录。查看运行状态和日志可用 `docker compose -p verso ps` 和 `docker compose -p verso logs --tail 100 app`。

## 写作与阅读

- 在后台新建文章，直接编辑 Markdown。工具栏提供小标题、粗体、斜体、引用、列表、行内代码、链接和图片。可以粘贴剪贴板中的图片。预览和阅读共用同一套排版。
- 正文保留段首缩进、行内连续空格和单次换行。四个空格也按文字缩进处理。多行代码请用上下各一行的三个反引号包围。
- 标题和分类必填，发布时还需要正文。分类可直接输入。文章链接留空会生成标识，也可填小写英文字母、数字和单连字符组成的短名。发布后改变短名会改变原链接。
- 勾选“首页精选”后，发布的文章会按发布时间倒序进入首屏。取消全部精选时，首页直接显示文章列表。封面、摘要均可留空。手机上通过编辑器顶部的滑杆按钮打开这些设置。
- `Ctrl+S` 或 `⌘S` 保存草稿，已发布的文章会直接更新。未保存文字可在当前标签页刷新后恢复。不同窗口同时改同一篇文章时，系统会拒绝覆盖更新过的版本。
- 已发布文章可通过“更多操作”转为草稿或移入回收站。恢复的文章处于草稿状态，重新发布后才会显示。永久删除需要在回收站确认。
- `Ctrl+K` 或 `⌘K` 搜索标题、分类、摘要和正文，方向键选取，回车打开。日期按北京时间显示。
- 在站点设置中编辑名称、简介、联系邮箱和关于页。邮箱留空时不显示联系链接。站点简介用于页面摘要和订阅源。

## 数据与素材

首次启动自动建表，从 `backend/site.json` 和 `backend/seed.json` 写入站点和 9 篇示例文章。初始内容是虚构的第一人称写作样例，均可在后台替换。后续启动不会覆盖修改或补回已经删除的文章。

首页、归档和搜索每次加载 9 篇，后台每次加载 20 篇。点击“更多文章”追加下一页。分类和搜索在数据库中对全部符合条件的文章生效。列表只传摘要，打开文章或进入编辑器时获取对应正文。

- `GET /api/posts?page=2&page_size=9` 支持 `category` 和 `q`。首个无搜索词的页面还包含分类和精选摘要。`GET /api/posts/{slug}` 返回已发布文章和下一篇的链接信息。
- 登录后访问 `GET /api/admin/posts` 可用 `status` 和 `q` 筛选，默认 `all` 排除回收站。`GET /api/admin/posts/{id}` 返回可编辑的完整文章。
- 两种列表的返回值都包含 `items`、`total`、`page` 和 `page_size`。页码从 1 开始，单页最多 100 篇。

- 九张初始插图在 `public/photos/`，使用内置 imagegen 生成。[图像提示词](docs/art-direction.md)记录了每张图的构图要求。
- 上传目录为 `uploads/`，可用 `UPLOAD_DIR` 改写。接受 10 MiB 以内、最多 3200 万像素的静态 JPEG、PNG、WebP 或 AVIF，写入时重编码为 WebP。已上传文件可通过地址公开访问，包括草稿中的图片。删除文章不会删除可能被别处引用的图片。
- 备份时同时保存数据库、上传目录及受保护的配置。构建产物 `dist/` 可重新生成。字体由 Fontsource 随站点分发，浏览器无需访问外部字体或图片站点。

## 本地开发

推荐 Python 3.14、uv 和 Node.js 24。以下步骤适用于新的 Windows 副本。已有配置时跳过复制步骤。后续启动可双击 `start.cmd`，按 `Ctrl+C` 停止。

```powershell
Copy-Item -LiteralPath .env.example -Destination .env
uv sync --project backend --frozen
.\backend\.venv\Scripts\python.exe backend\set_password.py
npm.cmd ci
npm.cmd run build
.\start.cmd
```

启动前在 `.env` 里配置 `DATABASE_URL`，接受 `postgresql+psycopg://user:password@host:port/database` 格式，密码里的特殊字符需进行 URL 编码。空值用于本地 SQLite 试用。已填写 PostgreSQL 地址时，连接失败会停止启动，不会自动改写到其他数据库。缺少管理员哈希时后台登录关闭。系统环境变量优先于配置文件。

在 Linux 或 macOS 上，可在项目根目录执行以下命令。

```sh
test -f .env || install -m 600 .env.example .env
uv sync --project backend --frozen
backend/.venv/bin/python backend/set_password.py
npm ci
npm run build
backend/.venv/bin/python -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8000
```

前端开发时单独执行 `npm run dev`，Vite 会把接口和上传请求转给本机 8000 端口。修改前端后执行 `npm run build` 重新生成正式页面。

## 验收

```powershell
.\backend\.venv\Scripts\python.exe -m pytest backend -q
.\backend\.venv\Scripts\ruff.exe check backend
.\backend\.venv\Scripts\ruff.exe format --check backend
npm.cmd run build
npm.cmd run test:e2e
```

后端测试和 Playwright 浏览器测试使用单独的临时 SQLite 库和上传目录。浏览器测试在 8041 端口启动临时服务，Windows 默认使用本机 Chrome，设置 `$env:CAPTURE="1"` 可输出验收截图到 `.review/e2e/`。
