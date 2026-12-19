import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { LoaderCircle, X } from "lucide-react";
import { issueDate, preference, readTime, type Article } from "./model";

export function Brand({ name }: { name: string }) {
  return (
    <Link className="brand" to="/">
      <img width="48" height="44" alt="" src="/mark.svg?v=2" />
      <span>{name}</span>
    </Link>
  );
}
export function Theme() {
  const [dark, setDark] = useState(
    document.documentElement.dataset.theme === "dark",
  );
  const label = dark ? "Light mode" : "Dark mode";
  return (
    <button
      type="button"
      className="icon"
      title={label}
      aria-label={label}
      onClick={() => {
        const theme = dark ? "light" : "dark";
        document.documentElement.dataset.theme = theme;
        setDark(!dark);
        preference("theme", theme);
      }}
    >
      <svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true">
        <circle
          cx="12"
          cy="12"
          r="9"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
        />
        <path d="M12 3a9 9 0 0 1 0 18Z" fill="currentColor" />
      </svg>
    </button>
  );
}

export function Overlay({
  children,
  onClose,
  label,
  className = "",
}: {
  children: ReactNode;
  onClose: () => void;
  label: string;
  className?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    el.showModal();
    el.querySelector<HTMLElement>("[data-focus]")?.focus();
    return () => {
      el.close();
      document.body.style.overflow = overflow;
    };
  }, []);
  return (
    <dialog
      className={className}
      ref={dialog}
      aria-label={label}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div>{children}</div>
    </dialog>
  );
}

export function Notice({
  message,
  onClose,
}: {
  message: string;
  onClose: () => void;
}) {
  useEffect(() => {
    const id = setTimeout(onClose, 3000);
    return () => clearTimeout(id);
  }, [message]);
  return (
    <div className="notice" role="status">
      {message}
      <button className="icon" aria-label="Close" onClick={onClose}>
        <X />
      </button>
    </div>
  );
}
export function Loading({
  error,
  retry,
}: {
  error?: Error;
  retry?: () => void;
}) {
  return (
    <div className="loading" role="status">
      {error ? (
        <>
          {error.message}
          <button className="secondary" onClick={retry}>
            Retry
          </button>
        </>
      ) : (
        <LoaderCircle className="spin" aria-label="Loading" />
      )}
    </div>
  );
}

export function Cover({
  src,
  eager = false,
  fallback,
}: {
  src: string;
  eager?: boolean;
  fallback?: ReactNode;
}) {
  const [broken, setBroken] = useState("");
  return src && broken !== src ? (
    <img
      src={src}
      alt=""
      loading={eager ? "eager" : "lazy"}
      fetchPriority={eager ? "high" : "auto"}
      onError={() => setBroken(src)}
    />
  ) : (
    (fallback ?? (
      <div className="no-photo">
        <img src="/mark.svg?v=2" alt="" />
      </div>
    ))
  );
}

type MetaProps =
  | { p: Pick<Article, "category" | "published_at">; short: true }
  | {
      p:
        | Article
        | (Pick<Article, "category" | "published_at"> & {
            read_minutes: number;
          });
      short?: false;
    };

export function Meta({ p, short = false }: MetaProps) {
  return (
    <div className="meta">
      <span>{p.category}</span>
      {p.published_at && (
        <time dateTime={p.published_at}>{issueDate(p.published_at)}</time>
      )}
      {!short && "body" in p && <span>{readTime(p.body)}</span>}
      {!short && "read_minutes" in p && <span>{p.read_minutes} min read</span>}
    </div>
  );
}
