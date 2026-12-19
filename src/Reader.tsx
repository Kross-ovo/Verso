import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowRight, Link2, ArrowUp } from "lucide-react";
import { api, postLink, useLoad, useTitle, type PostDetail } from "./model";
import { ArticleView } from "./ArticleView";
import { Loading, Notice } from "./shared";
import { Missing } from "./Journal";

export default function Reader({
  initial,
  siteName,
}: {
  initial: PostDetail | null;
  siteName: string;
}) {
  const { slug = "" } = useParams();
  const {
    value: post,
    error,
    retry,
  } = useLoad(() =>
    initial?.slug === slug
      ? Promise.resolve(initial)
      : api<PostDetail>("posts/" + encodeURIComponent(slug)),
  );
  useTitle(post ? post.title + " · " + siteName : siteName);
  if (error?.status === 404) return <Missing />;
  if (!post) return <Loading error={error} retry={retry} />;
  return <Article post={post} />;
}

function Article({ post }: { post: PostDetail }) {
  const { next } = post;
  const progress = useRef<HTMLDivElement>(null);
  const [message, setMessage] = useState("");
  useEffect(() => {
    const update = () => {
      const height = document.documentElement.scrollHeight - innerHeight;
      if (progress.current)
        progress.current.style.transform =
          "scaleX(" + Math.min(1, scrollY / Math.max(1, height)) + ")";
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);
  async function copy() {
    try {
      await navigator.clipboard.writeText(location.href);
      setMessage("Link copied");
    } catch {
      setMessage("Copy the link from your address bar.");
    }
  }
  return (
    <>
      <div ref={progress} className="progress" />
      <ArticleView post={post} />
      <div className="end">
        <div>
          <Link to={"/?category=" + encodeURIComponent(post.category)}>
            {post.category}
          </Link>
          <button
            className="icon"
            aria-label="Copy link"
            title="Copy link"
            onClick={copy}
          >
            <Link2 />
          </button>
          <button
            className="icon"
            aria-label="Back to top"
            onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          >
            <ArrowUp />
          </button>
        </div>
        {next && (
          <Link to={postLink(next)}>
            <span>Next article</span>
            <h3>{next.title}</h3>
            <ArrowRight />
          </Link>
        )}
      </div>
      {message && <Notice message={message} onClose={() => setMessage("")} />}
    </>
  );
}
