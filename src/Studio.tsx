import { useEffect, useState, type FormEvent } from "react";
import {
  Link,
  NavLink,
  Navigate,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Ellipsis,
  Eye,
  EyeOff,
  FilePenLine,
  LogOut,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Star,
  Trash2,
} from "lucide-react";
import {
  ApiError,
  api,
  date,
  postLink,
  useLoad,
  useTitle,
  type AdminPage,
  type Post,
  type PostSummary,
  type Site,
  type Status,
} from "./model";
import { Brand, Cover, Loading, Notice, Overlay, Theme } from "./shared";
import Editor from "./Editor";
import { useGuard } from "./useGuard";
import { useDebouncedSearch, usePostPages } from "./usePostPages";
import "./studio.css";

export type StudioActions = {
  notify: (message: string) => void;
  fail: (e: unknown) => void;
};
function Login({ site, success }: { site: Site; success: () => void }) {
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    try {
      await api(
        "admin/login",
        "POST",
        Object.fromEntries(new FormData(event.currentTarget)),
      );
      success();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="login">
      <div className="login-art">
        <img src="/photos/stairs.webp" alt="" />
      </div>
      <main>
        <div>
          <Brand name={site.name} />
          <Theme />
        </div>
        <form onSubmit={login}>
          <h1>管理登录</h1>
          <label className="field">
            账号
            <input name="username" autoComplete="username" required />
          </label>
          <div className="field">
            <label htmlFor="password">密码</label>
            <div className="password">
              <input
                id="password"
                name="password"
                type={show ? "text" : "password"}
                autoComplete="current-password"
                required
              />
              <button
                className="icon"
                type="button"
                aria-label={show ? "隐藏密码" : "显示密码"}
                onClick={() => setShow((v) => !v)}
              >
                {show ? <EyeOff /> : <Eye />}
              </button>
            </div>
          </div>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="primary" disabled={busy}>
            {busy ? "登录中" : "登录"}
            <ArrowRight />
          </button>
        </form>
        <Link to="/">
          <ArrowLeft />
          返回首页
        </Link>
      </main>
    </div>
  );
}

function Bar({ site, logout }: { site: Site; logout: () => void }) {
  return (
    <div className="bar">
      <header className="mast wrap">
        <Brand name={site.name} />
        <nav>
          <NavLink to="/admin" end>
            文章
          </NavLink>
          <NavLink to="/admin/settings">站点设置</NavLink>
        </nav>
        <div className="actions">
          <Link to="/" className="visit" target="_blank">
            访问站点
            <ArrowUpRight />
          </Link>
          <span className="divider" />
          <Theme />
          <button
            className="icon"
            aria-label="退出登录"
            title="退出登录"
            onClick={logout}
          >
            <LogOut />
          </button>
        </div>
      </header>
    </div>
  );
}

const tabs = {
  all: "全部",
  published: "已发布",
  draft: "草稿",
  trash: "回收站",
};
function Dashboard({ notify, fail }: StudioActions) {
  const [tab, setTab] = useState<keyof typeof tabs>("all");
  const [query, setQuery] = useState("");
  const search = useDebouncedSearch(query);
  const [confirm, setConfirm] = useState<PostSummary>();
  const [open, setOpen] = useState(0);
  const [pending, setPending] = useState(0);
  const { data, error, loading, hasMore, more, retry, refresh } =
    usePostPages<AdminPage>(
      `admin/posts?status=${tab}&page_size=20&q=${encodeURIComponent(search)}`,
    );
  const searching = query.trim() !== search;
  const rows = searching ? [] : (data?.items ?? []);
  useEffect(() => {
    if (error?.status === 401) fail(error);
  }, [error, fail]);
  useEffect(() => {
    const close = (e: Event) => {
      if (!(e.target as Element).closest(".post-tools")) setOpen(0);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(0);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  async function update(p: PostSummary, status: Status | "remove") {
    setConfirm(undefined);
    setOpen(0);
    setPending(p.id);
    try {
      const path = "admin/posts/" + p.id;
      // The list omits the body. Only act on the version the user saw.
      const post = await api<Post>(path);
      if (post.version !== p.version)
        throw new ApiError("文章已在其他窗口修改，请核对后重试", 409);
      if (status === "remove") {
        await api(path, "DELETE");
        notify("文章已删除");
      } else {
        await api(path, "PUT", { ...post, status });
        notify(
          status === "trash"
            ? "已移入回收站"
            : p.status === "trash"
              ? "已恢复为草稿"
              : "已转为草稿",
        );
      }
      refresh();
    } catch (e) {
      if (e instanceof ApiError && (e.status === 404 || e.status === 409))
        refresh();
      fail(e);
    } finally {
      setPending(0);
    }
  }
  return (
    <main className="workspace">
      <div className="studio-heading">
        <h1>文章管理</h1>
        <Link className="primary" to="/admin/new">
          <Plus />
          写文章
        </Link>
      </div>
      <div className="table-top">
        <div className="filters">
          {(Object.keys(tabs) as (keyof typeof tabs)[]).map((t) => (
            <button
              key={t}
              disabled={!!pending}
              aria-pressed={tab === t}
              onClick={() => {
                setTab(t);
                setOpen(0);
              }}
            >
              {tabs[t]} <span>{data?.counts[t] ?? "–"}</span>
            </button>
          ))}
        </div>
        <label className="find">
          <Search />
          <input
            aria-label="搜索文章"
            placeholder="搜索文章"
            value={query}
            type="search"
            maxLength={500}
            readOnly={!!pending}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(0);
            }}
          />
        </label>
      </div>
      <table className="post-table" aria-busy={loading || searching}>
        <thead>
          <tr>
            <th>文章</th>
            <th>分类</th>
            <th>状态</th>
            <th>更新日期</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => {
            const edit = "/admin/edit/" + p.id;
            const title = (
              <>
                <div className="thumb">
                  <Cover src={p.cover} />
                </div>
                <span>{p.title}</span>
                {p.featured && (
                  <Star
                    className="star"
                    fill="currentColor"
                    aria-label="精选"
                  />
                )}
              </>
            );
            return (
              <tr key={p.id}>
                <td>
                  {p.status === "trash" ? (
                    <div className="post-name">{title}</div>
                  ) : (
                    <Link className="post-name" to={edit}>
                      {title}
                    </Link>
                  )}
                </td>
                <td>{p.category}</td>
                <td>
                  <span className={"status " + p.status}>{tabs[p.status]}</span>
                </td>
                <td>{date(p.updated_at)}</td>
                <td>
                  {p.status === "trash" ? (
                    <div className="post-tools">
                      <button
                        className="icon"
                        aria-label="恢复为草稿"
                        title="恢复为草稿"
                        disabled={!!pending}
                        onClick={() => update(p, "draft")}
                      >
                        <RotateCcw />
                      </button>
                      <button
                        className="icon"
                        aria-label="彻底删除"
                        title="彻底删除"
                        disabled={!!pending}
                        onClick={() => setConfirm(p)}
                      >
                        <Trash2 />
                      </button>
                    </div>
                  ) : (
                    <div className="post-tools">
                      <Link
                        to={edit}
                        aria-label="编辑文章"
                        title="编辑文章"
                        className="icon"
                      >
                        <Pencil />
                      </Link>
                      <button
                        className="icon"
                        disabled={!!pending}
                        aria-label="更多操作"
                        aria-expanded={p.id === open}
                        onClick={() => setOpen(p.id === open ? 0 : p.id)}
                      >
                        <Ellipsis />
                      </button>
                      {p.id === open && (
                        <div className="popover">
                          {p.status === "published" && (
                            <>
                              <Link
                                to={postLink(p)}
                                target="_blank"
                                onClick={() => setOpen(0)}
                              >
                                <ArrowUpRight />
                                查看文章
                              </Link>
                              <button onClick={() => update(p, "draft")}>
                                <FilePenLine />
                                转为草稿
                              </button>
                            </>
                          )}
                          <button
                            className="danger"
                            onClick={() => update(p, "trash")}
                          >
                            <Trash2 />
                            移入回收站
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {searching ? (
        <Loading />
      ) : error || !data ? (
        <Loading error={error} retry={retry} />
      ) : !data.items.length ? (
        <div className="empty">{search ? "没有找到文章" : "暂无文章"}</div>
      ) : (
        hasMore && (
          <button
            className="secondary more"
            disabled={loading || !!pending}
            onClick={more}
          >
            {loading ? "加载中" : "更多文章"}
          </button>
        )
      )}
      {confirm && (
        <Overlay
          label="删除文章"
          className="confirm"
          onClose={() => setConfirm(undefined)}
        >
          <h2>永久删除这篇文章？</h2>
          <p>{confirm.title}</p>
          <div>
            <button className="secondary" onClick={() => setConfirm(undefined)}>
              取消
            </button>
            <button
              className="primary"
              onClick={() => update(confirm, "remove")}
            >
              彻底删除
            </button>
          </div>
        </Overlay>
      )}
    </main>
  );
}

function Settings({
  site,
  onSave,
  fail,
}: {
  site: Site;
  onSave: (s: Site) => void;
  fail: StudioActions["fail"];
}) {
  const [data, setData] = useState(site);
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(site) !== JSON.stringify(data);
  useGuard(dirty);
  const bind = (key: keyof Site) => ({
    value: data[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setData({ ...data, [key]: e.target.value }),
  });
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const result = await api<Site>("admin/site", "PUT", data);
      setData(result);
      onSave(result);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="workspace settings" onSubmit={save}>
      <div className="studio-heading">
        <h1>站点设置</h1>
        <button className="primary" disabled={busy || !dirty}>
          保存更改
        </button>
      </div>
      <label className="field">
        站点名称
        <input required maxLength={36} {...bind("name")} />
      </label>
      <label className="field">
        站点简介
        <input maxLength={180} {...bind("tagline")} />
      </label>
      <label className="field">
        联系邮箱
        <input type="email" maxLength={254} {...bind("email")} />
      </label>
      <label className="field">
        关于页面
        <textarea maxLength={50000} rows={11} {...bind("about")} />
      </label>
    </form>
  );
}

export default function Studio() {
  const {
    value: site,
    setValue: setSite,
    error: siteError,
    retry: retrySite,
  } = useLoad(() => api<Site>("site"));
  const {
    value: user,
    error,
    retry,
  } = useLoad(() => api<{ username: string }>("admin/me"));
  const [message, notify] = useState("");
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  useTitle("管理 · " + (site?.name || "间页"));
  function fail(e: unknown) {
    const err = e as { status: number; message: string };
    if (err.status === 401) {
      retry();
      return;
    }
    notify(err.message);
  }
  async function logout() {
    try {
      await api("admin/logout", "POST", {});
      retry();
    } catch (e) {
      fail(e);
    }
  }
  if (!site) return <Loading error={siteError} retry={retrySite} />;
  if (error?.status === 401) return <Login site={site} success={retry} />;
  if (!user) return <Loading error={error} retry={retry} />;
  const actions: StudioActions = { notify, fail };
  const bar = <Bar site={site} logout={logout} />;
  return (
    <div className="studio">
      <Routes>
        <Route
          index
          element={
            <>
              {bar}
              <Dashboard {...actions} />
            </>
          }
        />
        <Route
          path="settings"
          element={
            <>
              {bar}
              <Settings
                site={site}
                fail={fail}
                onSave={(s) => {
                  setSite(s);
                  notify("站点设置已保存");
                }}
              />
            </>
          }
        />
        <Route path="new" element={<Editor key="new" {...actions} />} />
        <Route
          path="edit/:id"
          element={<Editor key={pathname} {...actions} />}
        />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
      {message && <Notice message={message} onClose={() => notify("")} />}
    </div>
  );
}
