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
  issueDate,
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

// The two fans share a spine, like a book held partly open.
function Frontispiece() {
  return (
    <svg
      className="login-art"
      aria-hidden="true"
      viewBox="0 0 640 760"
      preserveAspectRatio="xMidYMid slice"
      fill="none"
    >
      <circle cx="384" cy="236" r="88" fill="#f5f0de" />
      <path d="M268 511 Q460 239 704 298 V800 H268Z" fill="#121e44" />
      <path d="M268 511 Q118 324 -100 380 V800 H268Z" fill="#293b86" />
      {Array.from({ length: 63 }, (_, i) => (
        <g key={i} transform={`translate(0 ${i * 4.6})`}>
          <path
            d={`M268 511 Q${118 - i} ${324 + i * 1.15} -100 ${380 - i * 2.6}`}
            stroke="#a6baf0"
            strokeWidth="1.2"
          />
          <path
            d={`M268 511 Q${460 - i} ${239 - i * 1.3} 704 ${298 + i * 1.1}`}
            stroke="#f5f0de"
            strokeWidth="1.3"
          />
        </g>
      ))}
    </svg>
  );
}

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
      <Frontispiece />
      <main>
        <div>
          <Brand name={site.name} />
          <Theme />
        </div>
        <form onSubmit={login}>
          <p className="studio-label">Editorial studio</p>
          <h1>Sign in</h1>
          <label className="field">
            Username
            <input name="username" autoComplete="username" required />
          </label>
          <div className="field">
            <label htmlFor="password">Password</label>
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
                aria-label={show ? "Hide password" : "Show password"}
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
            {busy ? "Signing in…" : "Sign in"}
            <ArrowRight />
          </button>
        </form>
        <Link to="/">
          <ArrowLeft />
          Back to journal
        </Link>
      </main>
    </div>
  );
}

function Bar({ site, logout }: { site: Site; logout: () => void }) {
  return (
    <div className="bar">
      <header className="studio-mast wrap">
        <Brand name={site.name} />
        <nav aria-label="Studio">
          <NavLink to="/admin" end>
            Posts
          </NavLink>
          <NavLink to="/admin/settings">Settings</NavLink>
        </nav>
        <div className="studio-actions">
          <Link to="/" className="visit" target="_blank">
            View site
            <ArrowUpRight />
          </Link>
          <span className="divider" />
          <Theme />
          <button
            className="icon"
            aria-label="Sign out"
            title="Sign out"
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
  all: "All",
  published: "Published",
  draft: "Drafts",
  trash: "Trash",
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
        throw new ApiError(
          "This post changed in another window. Review the latest version and try again.",
          409,
        );
      if (status === "remove") {
        await api(path, "DELETE");
        notify("Post deleted");
      } else {
        await api(path, "PUT", { ...post, status });
        notify(
          status === "trash"
            ? "Moved to trash"
            : p.status === "trash"
              ? "Restored as draft"
              : "Reverted to draft",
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
        <div>
          <p className="studio-label">Editorial studio</p>
          <h1>Posts</h1>
        </div>
        <Link className="primary" to="/admin/new">
          <Plus />
          New post
        </Link>
      </div>
      <div className="table-top">
        <div
          className="post-filters"
          role="group"
          aria-label="Filter by status"
        >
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
            aria-label="Search posts"
            placeholder="Search posts"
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
            <th>Title</th>
            <th>Category</th>
            <th>Status</th>
            <th>Updated</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => {
            const edit = "/admin/edit/" + p.id;
            const title = (
              <>
                <div className="thumb" aria-hidden="true">
                  <Cover
                    src={p.cover}
                    fallback={
                      <i className="folio">{String(p.id).padStart(2, "0")}</i>
                    }
                  />
                </div>
                <span>{p.title}</span>
                {p.featured && (
                  <Star
                    className="star"
                    fill="currentColor"
                    aria-label="Featured"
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
                  <span className={"status " + p.status}>
                    {p.status === "draft" ? "Draft" : tabs[p.status]}
                  </span>
                </td>
                <td>
                  <time dateTime={p.updated_at}>{issueDate(p.updated_at)}</time>
                </td>
                <td>
                  {p.status === "trash" ? (
                    <div className="post-tools">
                      <button
                        className="icon"
                        aria-label="Restore as draft"
                        title="Restore as draft"
                        disabled={!!pending}
                        onClick={() => update(p, "draft")}
                      >
                        <RotateCcw />
                      </button>
                      <button
                        className="icon"
                        aria-label="Delete permanently"
                        title="Delete permanently"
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
                        aria-label="Edit post"
                        title="Edit post"
                        className="icon"
                      >
                        <Pencil />
                      </Link>
                      <button
                        className="icon"
                        disabled={!!pending}
                        aria-label="More actions"
                        title="More actions"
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
                                View post
                              </Link>
                              <button onClick={() => update(p, "draft")}>
                                <FilePenLine />
                                Revert to draft
                              </button>
                            </>
                          )}
                          <button
                            className="danger"
                            onClick={() => update(p, "trash")}
                          >
                            <Trash2 />
                            Move to trash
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
        <div className="empty">
          {search ? "No matching posts" : "No posts yet"}
        </div>
      ) : (
        hasMore && (
          <button
            className="secondary more-posts"
            disabled={loading || !!pending}
            onClick={more}
          >
            {loading ? "Loading…" : "More posts"}
          </button>
        )
      )}
      {confirm && (
        <Overlay
          label="Delete post"
          className="confirm"
          onClose={() => setConfirm(undefined)}
        >
          <h2>Permanently delete this post?</h2>
          <p>“{confirm.title}” will be deleted. This cannot be undone.</p>
          <div>
            <button className="secondary" onClick={() => setConfirm(undefined)}>
              Cancel
            </button>
            <button
              className="primary"
              onClick={() => update(confirm, "remove")}
            >
              Delete permanently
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
        <div>
          <p className="studio-label">Editorial studio</p>
          <h1>Site settings</h1>
        </div>
        <button className="primary" disabled={busy || !dirty}>
          Save changes
        </button>
      </div>
      <label className="field">
        Site name
        <input required maxLength={36} {...bind("name")} />
      </label>
      <label className="field">
        Tagline
        <input maxLength={180} {...bind("tagline")} />
      </label>
      <label className="field">
        Contact email
        <input type="email" maxLength={254} {...bind("email")} />
      </label>
      <label className="field">
        About page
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
  useTitle("Studio · " + (site?.name || "Verso"));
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
                  notify("Settings saved");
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
