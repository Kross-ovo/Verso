import { useEffect, useState } from "react";
import { api, type ApiError, type PostPage } from "./model";

export function useDebouncedSearch(value: string) {
  const term = value.trim();
  const [search, setSearch] = useState(term);
  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(term), 180);
    return () => window.clearTimeout(timer);
  }, [term]);
  return term ? search : "";
}

type State<T> = {
  path: string;
  data?: T;
  loading: boolean;
  error?: ApiError;
};

export function usePostPages<T extends PostPage>(path: string, initial?: T) {
  const [state, setState] = useState<State<T>>({
    path,
    data: initial,
    loading: !initial,
  });
  // A filter change must not render the former query or append its late response.
  if (state.path !== path) {
    setState({ path, loading: true });
  }
  useEffect(() => {
    if (!state.loading || !state.path) return;
    const controller = new AbortController();
    const { data, path } = state;
    const page = (data?.page ?? 0) + 1;
    const url = path + (path.includes("?") ? "&" : "?") + "page=" + page;
    api<T>(url, "GET", undefined, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        if (!data) {
          setState({ path, data: result, loading: false });
          return;
        }
        // A newly published post can shift an item onto the following page.
        const seen = new Set(data.items.map((post) => post.id));
        const items = data.items.concat(
          result.items.filter((post) => !seen.has(post.id)),
        );
        setState({
          path,
          data: { ...data, items, page: result.page, total: result.total },
          loading: false,
        });
      })
      .catch((error: ApiError) => {
        if (!controller.signal.aborted)
          setState({ path, data, error, loading: false });
      });
    return () => controller.abort();
  }, [state]);

  const { data, error, loading } = state;
  const hasMore = !!data && data.page * data.page_size < data.total;
  const retry = () => setState({ path, data, loading: true });
  return {
    data,
    error,
    loading,
    hasMore,
    retry,
    more: () => {
      if (hasMore && !loading) retry();
    },
    refresh: () => setState({ path, loading: true }),
  };
}
