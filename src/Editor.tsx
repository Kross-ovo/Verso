import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Bold,
  Braces,
  Eye,
  FilePenLine,
  Heading2,
  ImagePlus,
  Italic,
  Link2,
  List,
  Quote,
  SlidersHorizontal,
  X,
} from "lucide-react";
import type { StudioActions } from "./Studio";
import { ArticleView } from "./ArticleView";
import { CategoryInput } from "./CategoryInput";
import {
  api,
  readTime,
  useLoad,
  type AdminPage,
  type Article,
  type Post,
} from "./model";
import { Cover, Loading } from "./shared";
import { useGuard } from "./useGuard";

const blank: Article = {
  title: "",
  category: "Essays",
  body: "",
  cover: "",
  slug: "",
  featured: false,
  excerpt: "",
  status: "draft",
  published_at: null,
};
const accept = "image/jpeg,image/webp,image/png,image/avif";
const commands = [
  ["Heading 2", Heading2, "## ", ""],
  ["Bold", Bold, "**", "**"],
  ["Italic", Italic, "*", "*"],
  ["Block quote", Quote, "> ", ""],
  ["List", List, "- ", ""],
  ["Inline code", Braces, "`", "`"],
  ["Link", Link2, "[", "](https://)"],
] as const;

export default function Editor(props: StudioActions) {
  const { id } = useParams();
  const { value, error, retry } = useLoad(async () => {
    const [page, saved] = await Promise.all([
      api<AdminPage>("admin/posts?page_size=1"),
      id ? api<Post>("admin/posts/" + encodeURIComponent(id)) : undefined,
    ]);
    return { categories: page.categories, saved };
  });
  useEffect(() => {
    if (error?.status === 401) props.fail(error);
  }, [error, props.fail]);
  if (
    (id && !/^[1-9]\d*$/.test(id)) ||
    error?.status === 404 ||
    value?.saved?.status === "trash"
  )
    return <Navigate to="/admin" replace />;
  if (!value) return <Loading error={error} retry={retry} />;
  return <Write {...props} {...value} />;
}

function Write({
  saved: initial,
  categories,
  notify,
  fail,
}: StudioActions & { saved?: Post; categories: string[] }) {
  const navigate = useNavigate();
  const [saved, setSaved] = useState(initial);
  const cache = "editing:" + (saved?.id || "new");
  const [form, setForm] = useState<Article>(() => {
    try {
      const backup = JSON.parse(sessionStorage.getItem(cache) || "null");
      if (backup && backup.version === saved?.version) return backup;
    } catch {
      /* Optional tab recovery */
    }
    return saved || blank;
  });
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState(false);
  const [uploading, setUploading] = useState(false);
  const body = useRef<HTMLTextAreaElement>(null);
  const inlineFile = useRef<HTMLInputElement>(null);
  const coverFile = useRef<HTMLInputElement>(null);
  const dirty = JSON.stringify(form) !== JSON.stringify(saved || blank);
  function clearBackup() {
    try {
      sessionStorage.removeItem(cache);
    } catch {
      /* Storage may be disabled */
    }
  }
  const allowNavigation = useGuard(dirty || busy || uploading, clearBackup);
  const published = saved?.status === "published";
  const count = form.body.match(/\S+/g)?.length ?? 0;
  function edit(data: Partial<Article>) {
    setForm((prev) => ({ ...prev, ...data }));
  }
  useEffect(() => {
    try {
      if (dirty) sessionStorage.setItem(cache, JSON.stringify(form));
      else sessionStorage.removeItem(cache);
    } catch {
      /* Saving to the server remains available without storage */
    }
  }, [cache, dirty, form]);

  async function save(status: "draft" | "published") {
    if (busy || uploading) return;
    if (!form.title.trim()) return notify("Enter a title.");
    if (!form.category.trim())
      return notify("Choose a category or type a new one.");
    if (status === "published" && !form.body.trim())
      return notify("Write the post before publishing.");
    setBusy(true);
    try {
      const result = await api<Post>(
        saved ? "admin/posts/" + saved.id : "admin/posts",
        saved ? "PUT" : "POST",
        {
          ...form,
          status,
          version: saved?.version,
        },
      );
      allowNavigation();
      clearBackup();
      setForm(result);
      setSaved(result);
      setPanel(false);
      if (!saved) navigate("/admin/edit/" + result.id, { replace: true });
      notify(
        status === "draft"
          ? "Draft saved"
          : published
            ? "Post updated"
            : "Post published",
      );
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!published) void save("draft");
        else if (dirty) void save("published");
      }
      if (e.key === "Escape") {
        setPanel(false);
        setPreview(false);
      }
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  });
  function format(start: string, end: string) {
    const area = body.current;
    if (!area) return;
    const a = area.selectionStart,
      b = area.selectionEnd;
    if (!end && a > 0 && area.value[a - 1] !== "\n") start = "\n" + start;
    const selected = area.value.slice(a, b);
    area.focus();
    const insertion = start + selected + end;
    // Preserve the native text area's undo history where supported.
    if (!document.execCommand("insertText", false, insertion)) {
      area.setRangeText(insertion, a, b, "end");
      edit({ body: area.value });
    }
    const from = a + start.length;
    area.setSelectionRange(from, from + selected.length);
  }
  async function upload(file: File, cover: boolean) {
    if (uploading) return;
    if (file.size > 10 * 1024 * 1024)
      return notify("Choose an image up to 10 MB.");
    setUploading(true);
    const data = new FormData();
    data.set("file", file);
    try {
      const result = await api<{ url: string }>("admin/upload", "POST", data);
      if (cover) edit({ cover: result.url });
      else format("\n\n![](" + result.url + ")\n\n", "");
    } catch (e) {
      fail(e);
    } finally {
      setUploading(false);
    }
  }
  function handleFile(e: ChangeEvent<HTMLInputElement>, cover: boolean) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) void upload(file, cover);
  }
  return (
    <div className="editor">
      <div className="bar">
        <div className="edit-bar wrap">
          <Link to="/admin" aria-label="Back to posts">
            <ArrowLeft />
            <span>Back to posts</span>
          </Link>
          <span className="divider" />
          <span className="save-state" aria-live="polite">
            {uploading
              ? "Uploading…"
              : busy
                ? "Saving…"
                : dirty
                  ? "Unsaved"
                  : published
                    ? "Published"
                    : saved
                      ? "Draft"
                      : "New post"}
          </span>
          <div className="editing-actions">
            {!preview && (
              <button
                className="icon panel-button"
                aria-label="Post settings"
                aria-controls="post-settings"
                aria-expanded={panel}
                onClick={() => setPanel(!panel)}
              >
                <SlidersHorizontal />
              </button>
            )}
            <button
              className="preview-button"
              disabled={uploading}
              onClick={() => {
                setPreview(!preview);
                setPanel(false);
                window.scrollTo(0, 0);
              }}
              aria-label={preview ? "Edit" : "Preview"}
            >
              {preview ? <FilePenLine /> : <Eye />}
              <span>{preview ? "Edit" : "Preview"}</span>
            </button>
            {!published && (
              <button
                className="secondary"
                onClick={() => save("draft")}
                disabled={busy || uploading}
              >
                Save draft
              </button>
            )}
            <button
              className="primary"
              onClick={() => save("published")}
              disabled={busy || uploading || (published && !dirty)}
            >
              {published ? "Update" : "Publish"}
            </button>
          </div>
        </div>
      </div>
      {preview ? (
        <div className="wrap preview">
          <ArticleView
            post={{
              ...form,
              published_at: form.published_at || new Date().toISOString(),
            }}
          />
        </div>
      ) : (
        <main className="wrap compose">
          <div className="writing">
            <textarea
              className="edit-title"
              rows={1}
              aria-label="Title"
              placeholder="Post title"
              maxLength={180}
              value={form.title}
              onChange={(e) =>
                edit({ title: e.target.value.replace(/[\r\n]+/g, " ") })
              }
              readOnly={busy}
            />
            <div className="toolbar" role="toolbar" aria-label="Markdown">
              {commands.map(([name, Icon, start, end]) => (
                <button
                  key={name}
                  title={name}
                  aria-label={name}
                  className="icon"
                  disabled={busy}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => format(start, end)}
                >
                  <Icon />
                </button>
              ))}
              <button
                className="icon"
                title="Insert image"
                aria-label="Insert image"
                disabled={busy || uploading}
                onClick={() => inlineFile.current?.click()}
              >
                <ImagePlus />
              </button>
              <input
                hidden
                type="file"
                accept={accept}
                ref={inlineFile}
                onChange={(e) => handleFile(e, false)}
              />
            </div>
            <textarea
              ref={body}
              className="edit-body"
              aria-label="Body"
              placeholder="Write in Markdown…"
              value={form.body}
              readOnly={busy}
              maxLength={500000}
              onChange={(e) => edit({ body: e.target.value })}
              onPaste={(e) => {
                const file = e.clipboardData.files?.[0];
                if (file?.type.startsWith("image/")) {
                  e.preventDefault();
                  void upload(file, false);
                }
              }}
            />
            <div className="word-count">
              {count.toLocaleString("en")} {count === 1 ? "word" : "words"}
              <span>·</span>
              {readTime(form.body)}
            </div>
          </div>
          {panel && (
            <button
              aria-label="Close sidebar"
              className="shade"
              onClick={() => setPanel(false)}
            />
          )}
          <aside
            id="post-settings"
            className={"post-settings" + (panel ? " expanded" : "")}
          >
            <div className="panel-head">
              Post settings
              <button
                className="icon"
                aria-label="Close settings"
                onClick={() => setPanel(false)}
              >
                <X />
              </button>
            </div>
            <div className="field">
              Cover
              <div className="cover-box">
                <button
                  className="upload"
                  disabled={busy || uploading}
                  aria-label={form.cover ? "Change cover" : "Upload cover"}
                  onClick={() => coverFile.current?.click()}
                >
                  {form.cover ? (
                    <Cover src={form.cover} />
                  ) : (
                    <>
                      <ImagePlus />
                      Upload cover
                    </>
                  )}
                </button>
                {form.cover && (
                  <button
                    className="icon clear"
                    disabled={busy}
                    title="Remove cover"
                    aria-label="Remove cover"
                    onClick={() => edit({ cover: "" })}
                  >
                    <X />
                  </button>
                )}
                <input
                  hidden
                  type="file"
                  accept={accept}
                  ref={coverFile}
                  onChange={(e) => handleFile(e, true)}
                />
              </div>
            </div>
            <CategoryInput
              choices={
                saved && !categories.includes(saved.category)
                  ? [saved.category, ...categories]
                  : categories
              }
              value={form.category}
              disabled={busy}
              onChange={(category) => edit({ category })}
            />
            <label className="field">
              Excerpt
              <textarea
                rows={4}
                maxLength={600}
                value={form.excerpt}
                readOnly={busy}
                onChange={(e) => edit({ excerpt: e.target.value })}
              />
            </label>
            <label className="field">
              Slug
              <input
                maxLength={120}
                placeholder="auto-generated"
                value={form.slug}
                readOnly={busy}
                onChange={(e) => edit({ slug: e.target.value })}
              />
            </label>
            <label className="switch">
              Feature on homepage
              <input
                type="checkbox"
                checked={form.featured}
                disabled={busy}
                onChange={(e) => edit({ featured: e.target.checked })}
              />
              <span />
            </label>
          </aside>
        </main>
      )}
    </div>
  );
}
