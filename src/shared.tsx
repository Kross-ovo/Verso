import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { LoaderCircle, Moon, Sun, X } from "lucide-react";
import { date, preference, readTime, type Article } from "./model";

export function Brand({ name }: { name: string }) {
  return (
    <Link className="brand" to="/">
      <img width="34" height="30" alt="" src="/mark.svg" />
      <span>{name}</span>
    </Link>
  );
}
export function Theme() {
  const [dark, setDark] = useState(
    document.documentElement.dataset.theme === "dark",
  );
  const label = dark ? "浅色模式" : "深色模式";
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
      {dark ? <Sun /> : <Moon />}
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
      <button className="icon" aria-label="关闭" onClick={onClose}>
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
            重试
          </button>
        </>
      ) : (
        <LoaderCircle className="spin" aria-label="加载中" />
      )}
    </div>
  );
}

export function Cover({
  src,
  eager = false,
}: {
  src: string;
  eager?: boolean;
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
    <div className="no-photo">
      <img src="/mark.svg" alt="" />
    </div>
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
        <time dateTime={p.published_at}>{date(p.published_at)}</time>
      )}
      {!short && "body" in p && <span>{readTime(p.body)}</span>}
      {!short && "read_minutes" in p && <span>{p.read_minutes} 分钟阅读</span>}
    </div>
  );
}
