import { expect, test as base } from "@playwright/test";
import type { Post } from "../src/model";

const test = base.extend<{ batch: Post[] }>({
  batch: async ({ page }, use) => {
    const api = page.request;
    const login = await api.post("/api/admin/login", {
      data: { username: "editor", password: "playwright-test" },
    });
    await expect(login).toBeOK();
    const posts: Post[] = [];
    try {
      // 1 篇草稿、10 篇早期文章、11 篇近期文章。前两篇都落在后台第二页。
      for (let i = 0; i < 22; i++) {
        const response = await api.post("/api/admin/posts", {
          data: {
            title: `分页样本第${i}篇`,
            category: i <= 10 ? "早期记录" : "近期记录",
            status: i === 0 ? "draft" : "published",
            body: i === 1 ? "巷口的最后一盏灯" : `第 ${i} 篇的正文`,
          },
        });
        await expect(response).toBeOK();
        posts.push(await response.json());
      }
      await use(posts);
    } finally {
      for (const { id } of posts) {
        const path = "/api/admin/posts/" + id;
        const current = await api.get(path);
        await expect(current).toBeOK();
        const trash = await api.put(path, {
          data: { ...(await current.json()), status: "trash" },
        });
        await expect(trash).toBeOK();
        await expect(await api.delete(path)).toBeOK();
      }
    }
  },
});

test("首页和归档按分类加载更多，阅读后返回已展开的列表", async ({
  page,
  batch,
}) => {
  const oldest = batch[1];
  const more = page.getByRole("button", { name: "更多文章" });
  const target = page.getByText(oldest.title, { exact: true });
  for (const path of ["/", "/archive"]) {
    await page.goto(path);
    const titles = page.locator("main h3");
    await expect(titles).toHaveCount(9);
    await expect(target).toHaveCount(0);
    await page.getByRole("button", { name: "早期记录" }).click();
    await expect(titles.first()).toHaveText(batch[10].title);
    await expect(titles).toHaveCount(9);
    await expect(target).toHaveCount(0);
    await more.click();
    await expect(titles).toHaveCount(10);
    await expect(more).toHaveCount(0);
    await target.click();
    await expect(page.locator("article .prose")).toHaveText(oldest.body);
    await page.goBack();
    await expect(titles).toHaveCount(10);
    await expect(target).toBeVisible();
  }

  await page.goto("/");
  await page.getByRole("button", { name: "搜索", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "搜索文章" }).fill(oldest.body);
  await dialog.getByText(oldest.title, { exact: true }).click();
  await expect(page.locator("article .prose")).toHaveText(oldest.body);
});

test("后台可跨页筛选状态和搜索，展开第二页后编辑完整正文", async ({
  page,
  batch,
}) => {
  const [draft, oldest] = batch;
  await page.goto("/admin");
  const rows = page.locator("tbody tr");
  const target = page.getByRole("link", { name: oldest.title });
  await expect(rows).toHaveCount(20);
  await expect(target).toHaveCount(0);
  await page.getByRole("button", { name: /^草稿/ }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText(draft.title);
  await page.getByRole("button", { name: /^全部/ }).click();
  await expect(rows).toHaveCount(20);
  const search = page.getByRole("searchbox", { name: "搜索文章" });
  await search.fill(oldest.body);
  await expect(rows).toHaveCount(1);
  await expect(target).toBeVisible();
  await search.clear();
  await expect(rows).toHaveCount(20);
  await expect(target).toHaveCount(0);
  await page.getByRole("button", { name: "更多文章" }).click();
  await target.click();
  const body = page.getByLabel("正文", { exact: true });
  await expect(body).toHaveValue(oldest.body);
  await body.fill("更新后的第二页正文");
  await page.getByRole("button", { name: "更新" }).click();
  await expect(page.getByText("文章已更新")).toBeVisible();
  await page.reload();
  await expect(body).toHaveValue("更新后的第二页正文");
});
