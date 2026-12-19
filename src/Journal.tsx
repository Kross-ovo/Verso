import {
  lazy,
  Suspense,
  useState,
  useEffect,
  useRef,
  useLayoutEffect,
} from "react";
import {
  Link,
  NavLink,
  Routes,
  Route,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import {
  Search,
  ArrowRight,
  ArrowLeft,
  LayoutGrid,
  List,
  ArrowUpRight,
  Rss,
  X,
  ArrowUp,
} from "lucide-react";
import {
  api,
  categories,
  date,
  match,
  postLink,
  preference,
  two,
  useLoad,
  useTitle,
  type Site,
  type Post,
} from "./model";
import { Brand, Theme, Loading, Overlay, Cover, Meta } from "./shared";
import "./journal.css";

const Reader = lazy(() => import("./Reader"));
const About = lazy(() => import("./About"));
type Collection = { posts: Post[] };
const pageSize = 9;
const position = new Map<string, number>();

async function loadJournal(): Promise<[Site, Post[]]> {
  const initial = document.getElementById("journal-data");
  if (initial?.textContent) {
    const data = JSON.parse(initial.textContent);
    initial.remove();
    return data;
  }
  return Promise.all([api<Site>("site"), api<Post[]>("posts")]);
}

function SearchBox({ posts, close }: { posts: Post[]; close: () => void }) {
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const results = posts.filter((p) => match(p, q));
  const nav = useNavigate();
  const list = useRef<HTMLDivElement>(null);
  function move(n: number) {
    const next = (active + n + results.length) % results.length;
    setActive(next);
    list.current?.children[next]?.scrollIntoView({ block: "nearest" });
  }
  return (
    <Overlay label="搜索文章" onClose={close} className="searchbox">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (results[active]) nav(postLink(results[active]));
        }}
      >
        <Search />
        <input
          data-focus
          aria-label="搜索文章"
          placeholder="搜索文章"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setActive(0);
            list.current?.scrollTo(0, 0);
          }}
          onKeyDown={(e) => {
            if (!results.length || e.nativeEvent.isComposing) return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              move(e.key === "ArrowDown" ? 1 : -1);
            }
          }}
        />
        <button
          type="button"
          aria-label="关闭"
          className="icon"
          onClick={close}
        >
          <X />
        </button>
      </form>
      <p>{q.trim() ? "搜索结果 · " + results.length : "近期文章"}</p>
      <div ref={list} className="results">
        {results.map((p, i) => (
          <Link
            key={p.id}
            to={postLink(p)}
            className={i === active ? "active" : ""}
            onPointerMove={() => setActive(i)}
          >
            <Cover src={p.cover} />
            <span>{p.title}</span>
            <small>{p.category}</small>
            <ArrowUpRight />
          </Link>
        ))}
      </div>
      {!results.length && <div className="empty">没有找到文章</div>}
    </Overlay>
  );
}

function Feature({ posts }: Collection) {
  const [index, setIndex] = useState(0);
  const x = useRef(0);
  const selected = posts.filter((p) => p.featured);
  if (!selected.length) return null;
  const change = (delta: number) =>
    setIndex((i) => (i + selected.length + delta) % selected.length);
  const post = selected[index] || selected[0];
  return (
    <section
      className="feature"
      aria-label="精选文章"
      onTouchStart={(e) => {
        x.current = e.touches[0].clientX;
      }}
      onTouchEnd={(e) => {
        const d = x.current - e.changedTouches[0].clientX;
        if (Math.abs(d) > 60) change(d > 0 ? 1 : -1);
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") change(-1);
        if (e.key === "ArrowRight") change(1);
      }}
    >
      {selected.map((p, i) => (
        <div key={p.id} className={"slide" + (index === i ? " current" : "")}>
          <Cover src={p.cover} eager={i === index} />
        </div>
      ))}
      <Link aria-live="polite" className="lead" to={postLink(post)}>
        <div key={post.id}>
          <div className="eyebrow">精选文章</div>
          <h1 className={post.title.length > 12 ? "long" : ""}>{post.title}</h1>
          <Meta p={post} />
          <span className="read">
            阅读全文
            <ArrowRight />
          </span>
        </div>
      </Link>
      {selected.length > 1 && (
        <div className="slide-controls">
          <div className="counter">
            {two(index + 1)}
            <div>
              <i
                style={{ width: ((index + 1) / selected.length) * 100 + "%" }}
              />
            </div>
            <span>{two(selected.length)}</span>
          </div>
          <button
            className="icon"
            onClick={() => change(-1)}
            aria-label="上一篇精选"
          >
            <ArrowLeft />
          </button>
          <button
            className="icon"
            onClick={() => change(1)}
            aria-label="下一篇精选"
          >
            <ArrowRight />
          </button>
        </div>
      )}
    </section>
  );
}

function Home({ posts }: Collection) {
  const [params, setParams] = useSearchParams();
  const [list, setList] = useState(() => preference("view") === "list");
  const category = params.get("category") || "";
  const filtered = category
    ? posts.filter((p) => p.category === category)
    : posts;
  const count = pageSize * Math.max(1, Number(params.get("page")) || 1);
  function toggle(value: boolean) {
    setList(value);
    preference("view", value ? "list" : "grid");
  }
  return (
    <>
      <Feature posts={posts} />
      <section className="latest">
        <div className="section-heading">
          <h2>最新文章</h2>
          <div className="filters">
            {["", ...categories(posts)].map((c) => (
              <button
                key={c}
                aria-pressed={category === c}
                onClick={() =>
                  setParams(c ? { category: c } : {}, { replace: true })
                }
              >
                {c || "全部"}
              </button>
            ))}
          </div>
          <div className="views">
            <button
              className="icon"
              aria-pressed={!list}
              aria-label="网格视图"
              title="网格视图"
              onClick={() => toggle(false)}
            >
              <LayoutGrid />
            </button>
            <button
              className="icon"
              aria-pressed={list}
              aria-label="列表视图"
              title="列表视图"
              onClick={() => toggle(true)}
            >
              <List />
            </button>
          </div>
        </div>
        <div className={list ? "entries rows" : "entries"} key={category}>
          {filtered.slice(0, count).map((p) => (
            <Link className="entry" key={p.id} to={postLink(p)}>
              <div className="photo">
                <Cover src={p.cover} />
              </div>
              <div className="info">
                <Meta p={p} short />
                <h3>{p.title}</h3>
                {p.excerpt && <p>{p.excerpt}</p>}
              </div>
              <ArrowUpRight className="row-arrow" />
            </Link>
          ))}
        </div>
        {!filtered.length && <div className="empty">暂无文章</div>}
        {filtered.length > count && (
          <button
            className="secondary more"
            onClick={() => {
              params.set("page", String(count / pageSize + 1));
              setParams(params, { replace: true });
            }}
          >
            更多文章
          </button>
        )}
      </section>
    </>
  );
}

function Archive({ posts }: Collection) {
  const [params, setParams] = useSearchParams();
  const filter = params.get("category") || "";
  const filtered = posts.filter((p) => !filter || p.category === filter);
  const years = Array.from(
    new Set(filtered.map((p) => date(p.published_at).slice(0, 4))),
  );
  return (
    <section className="archive narrow">
      <h1>
        文章归档<sup>{filtered.length}</sup>
      </h1>
      <div className="filters">
        {["", ...categories(posts)].map((c) => (
          <button
            key={c}
            aria-pressed={filter === c}
            onClick={() =>
              setParams(c ? { category: c } : {}, { replace: true })
            }
          >
            {c || "全部"}
          </button>
        ))}
      </div>
      {years.map((year) => (
        <section key={year}>
          <h2>{year}</h2>
          <div>
            {filtered
              .filter((p) => date(p.published_at).startsWith(year))
              .map((p) => (
                <Link to={postLink(p)} key={p.id}>
                  <time>{date(p.published_at).slice(5)}</time>
                  <h3>{p.title}</h3>
                  <span>{p.category}</span>
                  <ArrowUpRight />
                </Link>
              ))}
          </div>
        </section>
      ))}
      {!filtered.length && <div className="empty">暂无文章</div>}
    </section>
  );
}
export function Missing() {
  return (
    <div className="loading">
      <h1>404</h1>
      <Link className="secondary" to="/">
        返回首页
      </Link>
    </div>
  );
}

export default function Journal() {
  const { value, error, retry } = useLoad(loadJournal);
  const [search, setSearch] = useState(false);
  const { key, pathname } = useLocation();
  const [site, posts] = value || [];
  const name = site?.name || "间页";
  const title =
    pathname === "/archive"
      ? "归档"
      : pathname === "/about"
        ? "关于"
        : posts?.find((p) => postLink(p) === pathname)?.title;
  useTitle(title ? title + " · " + name : name);
  useEffect(() => {
    const hotkey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearch((s) => !s);
      }
    };
    window.addEventListener("keydown", hotkey);
    return () => window.removeEventListener("keydown", hotkey);
  }, []);
  useEffect(() => {
    setSearch(false);
  }, [key]);
  const last = useRef("");
  useLayoutEffect(() => {
    if (!value) return;
    if (last.current !== pathname) window.scrollTo(0, position.get(key) || 0);
    last.current = pathname;
    position.set(key, window.scrollY);
    const remember = () => position.set(key, window.scrollY);
    window.addEventListener("scroll", remember, { passive: true });
    return () => window.removeEventListener("scroll", remember);
  }, [key, pathname, value]);
  if (!posts || !site) return <Loading error={error} retry={retry} />;
  return (
    <div className="shell">
      <header className="mast wrap">
        <Brand name={name} />
        <nav>
          <NavLink to="/">首页</NavLink>
          <NavLink to="/archive">归档</NavLink>
          <NavLink to="/about">关于</NavLink>
        </nav>
        <div className="actions">
          <button
            className="icon"
            aria-label="搜索"
            title="搜索 (Ctrl K)"
            onClick={() => setSearch(true)}
          >
            <Search />
          </button>
          <span className="divider" />
          <Theme />
        </div>
      </header>
      <main className="wrap">
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route index element={<Home posts={posts} />} />
            <Route path="posts/:slug" element={<Reader posts={posts} />} />
            <Route path="archive" element={<Archive posts={posts} />} />
            <Route path="about" element={<About site={site} />} />
            <Route path="*" element={<Missing />} />
          </Routes>
        </Suspense>
      </main>
      <footer className="wrap">
        <span>
          © {new Date().getFullYear()} {name}
        </span>
        <a href="/feed.xml" title="RSS 订阅">
          <Rss />
          RSS
        </a>
        <Link to="/admin">管理</Link>
        <button
          className="icon"
          aria-label="回到顶部"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        >
          <ArrowUp />
        </button>
      </footer>
      {search && <SearchBox posts={posts} close={() => setSearch(false)} />}
    </div>
  );
}
