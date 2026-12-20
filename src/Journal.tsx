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
  date,
  issueDate,
  postLink,
  preference,
  two,
  useLoad,
  type Site,
  type PublicPage,
  type PostDetail,
} from "./model";
import { useDebouncedSearch, usePostPages } from "./usePostPages";
import { Brand, Theme, Loading, Overlay, Cover, Meta } from "./shared";
import { Print, Bookplate } from "./Print";
import "./journal.css";

const Reader = lazy(() => import("./Reader"));
const About = lazy(() => import("./About"));
const position = new Map<string, number>();
type JournalData = {
  site: Site;
  listing: PublicPage | null;
  post: PostDetail | null;
};

async function loadJournal(): Promise<JournalData> {
  const initial = document.getElementById("journal-data");
  if (initial?.textContent) {
    const data = JSON.parse(initial.textContent);
    initial.remove();
    return data;
  }
  return { site: await api<Site>("site"), listing: null, post: null };
}

function MorePosts({
  pages,
}: {
  pages: ReturnType<typeof usePostPages<PublicPage>>;
}) {
  if (pages.error) return <Loading error={pages.error} retry={pages.retry} />;
  if (!pages.data) return <Loading />;
  if (!pages.hasMore) return null;
  return (
    <button
      type="button"
      className="secondary more"
      disabled={pages.loading}
      onClick={pages.more}
    >
      {pages.loading ? "Loading" : "More articles"}
    </button>
  );
}

function SearchBox({ close }: { close: () => void }) {
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const search = useDebouncedSearch(q);
  const pages = usePostPages<PublicPage>(
    "posts?q=" + encodeURIComponent(search),
  );
  const waiting = q.trim() !== search;
  const results = waiting ? [] : (pages.data?.items ?? []);
  const nav = useNavigate();
  const list = useRef<HTMLDivElement>(null);
  function move(n: number) {
    const next = (active + n + results.length) % results.length;
    setActive(next);
    list.current?.children[next]?.scrollIntoView({ block: "nearest" });
  }
  return (
    <Overlay label="Search articles" onClose={close} className="searchbox">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (results[active]) nav(postLink(results[active]));
        }}
      >
        <Search />
        <input
          data-focus
          aria-label="Search articles"
          placeholder="Search articles"
          maxLength={500}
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
          aria-label="Close"
          className="icon"
          onClick={close}
        >
          <X />
        </button>
      </form>
      <p>
        {waiting || !pages.data
          ? "Search articles"
          : search
            ? "Results · " + pages.data.total
            : "Recent articles"}
      </p>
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
        {!waiting && <MorePosts pages={pages} />}
        {!waiting && pages.data?.total === 0 && (
          <div className="empty">No articles found.</div>
        )}
      </div>
    </Overlay>
  );
}

function Heading({ title }: { title: string }) {
  const i = title.lastIndexOf(" ");
  return (
    <h1 className={title.length > 41 ? "long" : ""}>
      {i < 0 ? (
        title
      ) : (
        <>
          {title.slice(0, i + 1)}
          <em>{title.slice(i + 1)}</em>
        </>
      )}
    </h1>
  );
}

function Feature({ selected }: { selected: PublicPage["featured"] }) {
  const [index, setIndex] = useState(0);
  const x = useRef(0);
  if (!selected.length) return null;
  const change = (delta: number) =>
    setIndex((i) => (i + selected.length + delta) % selected.length);
  const post = selected[index] || selected[0];
  return (
    <section
      className="feature"
      aria-label="Featured articles"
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
      <Link className="lead" to={postLink(post)}>
        <div className="lead-copy" key={post.id} aria-live="polite">
          <div className="eyebrow">
            <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
              {Array.from({ length: 8 }, (_, i) => (
                <path
                  key={i}
                  d="M12 0v24"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  transform={`rotate(${i * 22.5} 12 12)`}
                />
              ))}
            </svg>
            Featured <span>{post.category}</span>
          </div>
          <Heading title={post.title} />
          {post.excerpt && <p>{post.excerpt}</p>}
          <div className="lead-foot">
            <span className="read">
              Read article <ArrowUpRight />
            </span>
            <span>{post.read_minutes} min read</span>
          </div>
        </div>
        <div className="art" key={"art" + post.id}>
          <Cover src={post.cover} eager fallback={<Print index={index} />} />
        </div>
      </Link>
      {selected.length > 1 && (
        <div className="slide-controls">
          <button
            className="icon"
            onClick={() => change(-1)}
            aria-label="Previous feature"
          >
            <ArrowLeft />
          </button>
          <span className="counter">
            {two(index + 1)} <i /> <span>{two(selected.length)}</span>
          </span>
          <button
            className="icon"
            onClick={() => change(1)}
            aria-label="Next feature"
          >
            <ArrowRight />
          </button>
        </div>
      )}
    </section>
  );
}

function Home({ data }: { data: PublicPage }) {
  const [params, setParams] = useSearchParams();
  const EntriesHeading = data.featured.length ? "h2" : "h1";
  const [list, setList] = useState(() => preference("view") === "list");
  const category = params.get("category") || "";
  function toggle(value: boolean) {
    setList(value);
    preference("view", value ? "list" : "grid");
  }
  return (
    <>
      <Feature selected={data.featured} />
      <section className="latest">
        <div className="section-heading">
          <EntriesHeading>
            Latest <em>entries</em>
          </EntriesHeading>
          <div className="filters">
            {["", ...data.categories].map((c) => (
              <button
                key={c}
                aria-pressed={category === c}
                onClick={() =>
                  setParams(c ? { category: c } : {}, { replace: true })
                }
              >
                {c || "All"}
              </button>
            ))}
          </div>
          <div className="views">
            <button
              className="icon"
              aria-pressed={!list}
              aria-label="Grid view"
              title="Grid view"
              onClick={() => toggle(false)}
            >
              <LayoutGrid />
            </button>
            <button
              className="icon"
              aria-pressed={list}
              aria-label="List view"
              title="List view"
              onClick={() => toggle(true)}
            >
              <List />
            </button>
          </div>
        </div>
        <div className={list ? "entries rows" : "entries"} key={category}>
          {data.items.map((p) => (
            <Link className="entry" key={p.id} to={postLink(p)}>
              <div className="info">
                <Meta p={p} short />
                <h3>{p.title}</h3>
                {p.excerpt && <p>{p.excerpt}</p>}
              </div>
              <div className="photo">
                <Cover src={p.cover} fallback={<Bookplate seed={p.id} />} />
              </div>
              <ArrowUpRight className="row-arrow" />
            </Link>
          ))}
        </div>
        {!data.items.length && <div className="empty">No entries yet.</div>}
      </section>
    </>
  );
}

function Archive({ data }: { data: PublicPage }) {
  const [params, setParams] = useSearchParams();
  const filter = params.get("category") || "";
  const filtered = data.items;
  const years = Array.from(
    new Set(filtered.map((p) => date(p.published_at).slice(0, 4))),
  );
  return (
    <section className="archive narrow">
      <h1>
        Archive<sup>{data.total}</sup>
      </h1>
      <div className="filters">
        {["", ...data.categories].map((c) => (
          <button
            key={c}
            aria-pressed={filter === c}
            onClick={() =>
              setParams(c ? { category: c } : {}, { replace: true })
            }
          >
            {c || "All"}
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
                  <time>
                    {p.published_at && issueDate(p.published_at).split(",")[0]}
                  </time>
                  <h3>{p.title}</h3>
                  <span>{p.category}</span>
                  <ArrowUpRight />
                </Link>
              ))}
          </div>
        </section>
      ))}
      {!filtered.length && <div className="empty">No entries yet.</div>}
    </section>
  );
}
export function Missing() {
  return (
    <div className="loading">
      <h1>404</h1>
      <Link className="secondary" to="/">
        Back to journal
      </Link>
    </div>
  );
}

function JournalRoutes({ data }: { data: JournalData }) {
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const browsing =
    pathname === "/" || pathname === "/archive" || pathname === "/archive/";
  const category = params.get("category") || "";
  // Keep the last list while reading, but don't request it on a direct article visit.
  const [filter, setFilter] = useState(browsing ? category : null);
  if (browsing && filter !== category) setFilter(category);
  const pages = usePostPages<PublicPage>(
    filter === null ? "" : "posts?category=" + encodeURIComponent(filter),
    data.listing ?? undefined,
  );
  const listing = (
    <>
      {pages.data &&
        (pathname === "/" ? (
          <Home data={pages.data} />
        ) : (
          <Archive data={pages.data} />
        ))}
      <MorePosts pages={pages} />
    </>
  );
  return (
    <Routes>
      <Route index element={listing} />
      <Route path="archive" element={listing} />
      <Route
        path="posts/:slug"
        element={
          <Reader
            key={pathname}
            initial={data.post}
            siteName={data.site.name}
          />
        }
      />
      <Route path="about" element={<About site={data.site} />} />
      <Route path="*" element={<Missing />} />
    </Routes>
  );
}

export default function Journal() {
  const { value, error, retry } = useLoad(loadJournal);
  const [search, setSearch] = useState(false);
  const { key, pathname } = useLocation();
  const site = value?.site;
  const name = site?.name || "Verso";
  const title =
    pathname === "/archive"
      ? "Archive"
      : pathname === "/about"
        ? "About"
        : undefined;
  useEffect(() => {
    if (!pathname.startsWith("/posts/"))
      document.title = title ? title + " · " + name : name;
  }, [pathname, title, name]);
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
  if (!site || !value) return <Loading error={error} retry={retry} />;
  return (
    <div className="shell">
      <header className="mast wrap">
        <Brand name={name} />
        <nav>
          <NavLink to="/">Journal</NavLink>
          <NavLink to="/archive">Archive</NavLink>
          <NavLink to="/about">About</NavLink>
        </nav>
        <div className="actions">
          <button
            className="icon open-search"
            aria-label="Search"
            title="Search (Ctrl K)"
            onClick={() => setSearch(true)}
          >
            <Search />
            <span>Search</span>
          </button>
          <span className="divider" />
          <Theme />
        </div>
      </header>
      <main className="wrap">
        <Suspense fallback={<Loading />}>
          <JournalRoutes data={value} />
        </Suspense>
      </main>
      <footer className="wrap">
        <span>
          © {new Date().getFullYear()} {name}
        </span>
        <a href="/feed.xml" title="RSS feed">
          <Rss />
          RSS
        </a>
        <Link to="/admin">Admin</Link>
        <button
          className="icon"
          aria-label="Back to top"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        >
          <ArrowUp />
        </button>
      </footer>
      {search && <SearchBox close={() => setSearch(false)} />}
    </div>
  );
}
