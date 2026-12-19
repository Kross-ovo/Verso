import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { type Article } from "./model";
import { Bookplate } from "./Print";
import { Cover, Meta } from "./shared";
import { proseSpacing } from "./proseSpacing";
import "./reading.css";

export function Markdown({ text }: { text: string }) {
  return (
    <div className="prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, proseSpacing]}
        remarkRehypeOptions={{
          handlers: {
            // The default handler trims every line again during HTML conversion.
            text: (_, node) => ({ type: "text", value: node.value }),
            break: () => ({
              type: "element",
              tagName: "br",
              properties: {},
              children: [],
            }),
          },
        }}
        components={{
          img: ({ src, alt }) => (
            <img loading="lazy" src={src} alt={alt || ""} />
          ),
          table: ({ children }) => (
            <div className="table-scroll">
              <table>{children}</table>
            </div>
          ),
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}

export function ArticleView({ post }: { post: Article }) {
  return (
    <article className="reader">
      <header>
        <Meta p={post} />
        <h1>{post.title}</h1>
        {post.excerpt && <p>{post.excerpt}</p>}
      </header>
      {post.cover && (
        <div className="banner">
          <Cover
            src={post.cover}
            eager
            fallback={<Bookplate seed={post.title.length} />}
          />
        </div>
      )}
      <Markdown text={post.body} />
    </article>
  );
}
