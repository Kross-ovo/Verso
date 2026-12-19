import { useEffect, useState } from "react";

export type Site = {
  name: string;
  tagline: string;
  about: string;
  email: string;
};
export type Status = "draft" | "published" | "trash";
export type Article = {
  title: string;
  slug: string;
  excerpt: string;
  body: string;
  cover: string;
  category: string;
  featured: boolean;
  status: Status;
  published_at: string | null;
};
export type Post = Article & {
  id: number;
  updated_at: string;
  version: number;
};
export type PostSummary = Omit<Post, "body">;
export type PostDetail = Post & { next: Pick<Post, "title" | "slug"> | null };
export type PostPage = {
  items: PostSummary[];
  total: number;
  page: number;
  page_size: number;
  categories: string[];
};
export type PublicPage = PostPage & {
  featured: (PostSummary & { read_minutes: number })[];
};
export type AdminPage = PostPage & {
  counts: Record<Status | "all", number>;
};

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export async function api<T>(
  path: string,
  method = "GET",
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const multipart = body instanceof FormData;
  let response: Response;
  try {
    response = await fetch("/api/" + path, {
      method,
      signal,
      headers:
        body && !multipart ? { "Content-Type": "application/json" } : undefined,
      body: multipart ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Connection lost. Please try again.", 0);
  }
  if (response.status === 204) return undefined as T;
  const result = await response.json().catch(() => null);
  if (!response.ok || !result)
    throw new ApiError(
      typeof result?.detail === "string"
        ? result.detail
        : "Unable to reach the server. Please try again.",
      response.status,
    );
  return result;
}

export const date = (iso: string | null) =>
  iso
    ? new Date(iso)
        .toLocaleDateString("sv-SE", {
          timeZone: "Asia/Shanghai",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        })
        .replaceAll("-", ".")
    : "";
const formatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Shanghai",
  month: "short",
  day: "numeric",
  year: "numeric",
});
export const issueDate = (iso: string) => formatter.format(new Date(iso));
export const two = (n: number) => String(n).padStart(2, "0");
export function readTime(body: string) {
  const words =
    body.match(/[A-Za-z0-9À-ÖØ-öø-ÿ]+(?:['’-][A-Za-z0-9À-ÖØ-öø-ÿ]+)*/g)
      ?.length ?? 0;
  const han = body.match(/[\u3400-\u4dbf\u4e00-\u9fff]/g)?.length ?? 0;
  const minutes = Math.ceil((words * 350 + han * 220) / (220 * 350));
  return Math.max(1, minutes) + " min read";
}
export const postLink = (p: Pick<Post, "slug">) => "/posts/" + p.slug;

export function preference(key: string, value?: string) {
  try {
    if (value !== undefined) localStorage.setItem(key, value);
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function useTitle(title: string) {
  useEffect(() => {
    document.title = title;
  }, [title]);
}

export function useLoad<T>(load: () => Promise<T>) {
  const [value, setValue] = useState<T>();
  const [error, setError] = useState<ApiError>();
  const [key, setKey] = useState(0);
  useEffect(() => {
    let live = true;
    load()
      .then((d) => {
        if (live) setValue(d);
      })
      .catch((e) => {
        if (live) setError(e);
      });
    return () => {
      live = false;
    };
  }, [key]);
  return {
    value,
    error,
    setValue,
    retry: () => {
      setValue(undefined);
      setError(undefined);
      setKey((k) => k + 1);
    },
  };
}
