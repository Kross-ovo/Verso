import { Rss, Mail } from "lucide-react";
import { type Site } from "./model";
import { Print } from "./Print";
import { Markdown } from "./ArticleView";

export default function About({ site }: { site: Site }) {
  return (
    <div className="narrow about">
      <Print index={1} />
      <div>
        <h1>
          About <em>{site.name}</em>
        </h1>
        <Markdown text={site.about} />
        <div className="contact">
          {site.email && (
            <a href={"mailto:" + site.email}>
              <Mail />
              {site.email}
            </a>
          )}
          <a href="/feed.xml">
            <Rss />
            RSS feed
          </a>
        </div>
      </div>
    </div>
  );
}
