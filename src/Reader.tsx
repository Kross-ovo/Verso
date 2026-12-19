import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowRight, Link2, ArrowUp } from "lucide-react";
import { postLink, type Post } from "./model";
import { ArticleView } from "./ArticleView";
import { Notice } from "./shared";
import { Missing } from "./Journal";

export default function Reader({ posts }: { posts: Post[] }) {
  const { slug } = useParams();
  const index = posts.findIndex((p) => p.slug === slug);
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
  }, [slug]);
  if (index < 0) return <Missing />;
  const post = posts[index],
    next = posts[(index + 1) % posts.length];
  async function copy() {
    try {
      await navigator.clipboard.writeText(location.href);
      setMessage("已复制文章链接");
    } catch {
      setMessage("无法复制，请使用浏览器地址栏");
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
            aria-label="复制链接"
            title="复制链接"
            onClick={copy}
          >
            <Link2 />
          </button>
          <button
            className="icon"
            aria-label="返回顶部"
            onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          >
            <ArrowUp />
          </button>
        </div>
        {next !== post && (
          <Link to={postLink(next)}>
            <span>下一篇</span>
            <h3>{next.title}</h3>
            <ArrowRight />
          </Link>
        )}
      </div>
      {message && <Notice message={message} onClose={() => setMessage("")} />}
    </>
  );
}
