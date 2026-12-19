import { Rss, Mail } from "lucide-react";
import { type Site } from "./model";
import { Markdown } from "./ArticleView";

export default function About({ site }: { site: Site }) {
  return (
    <div className="narrow about">
      <img src="/photos/stairs.webp" alt="曲线形的白色旋梯" />
      <div>
        <h1>关于{site.name}</h1>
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
            RSS 订阅
          </a>
        </div>
      </div>
    </div>
  );
}
