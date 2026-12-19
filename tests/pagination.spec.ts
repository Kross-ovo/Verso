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
      // The draft and the earliest published article both fall on page two of the dashboard.
      for (let i = 0; i < 22; i++) {
        const response = await api.post("/api/admin/posts", {
          data: {
            title: `Journal entry ${i}`,
            category: i <= 10 ? "Early notes" : "Recent notes",
            status: i === 0 ? "draft" : "published",
            body:
              i === 1
                ? "The last lamp at the end of the lane"
                : `Text for entry ${i}`,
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

test("Load more filtered entries on the journal and archive, then return from a story", async ({
  page,
  batch,
}) => {
  const oldest = batch[1];
  const more = page.getByRole("button", { name: "More articles" });
  const target = page.getByText(oldest.title, { exact: true });
  for (const path of ["/", "/archive"]) {
    await page.goto(path);
    const titles = page.locator("main h3");
    await expect(titles).toHaveCount(9);
    await expect(target).toHaveCount(0);
    await page.getByRole("button", { name: "Early notes" }).click();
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
  await page.getByRole("button", { name: "Search", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("textbox", { name: "Search articles" })
    .fill(oldest.body);
  await dialog.getByText(oldest.title, { exact: true }).click();
  await expect(page.locator("article .prose")).toHaveText(oldest.body);
});

test("Filter and search across pages in the dashboard and edit a post on the second page", async ({
  page,
  batch,
}) => {
  const [draft, oldest] = batch;
  await page.goto("/admin");
  const rows = page.locator("tbody tr");
  const target = page.getByRole("link", { name: oldest.title, exact: true });
  await expect(rows).toHaveCount(20);
  await expect(target).toHaveCount(0);
  await page.getByRole("button", { name: /^Drafts/ }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText(draft.title);
  await page.getByRole("button", { name: /^All/ }).click();
  await expect(rows).toHaveCount(20);
  const search = page.getByRole("searchbox", { name: "Search posts" });
  await search.fill(oldest.body);
  await expect(rows).toHaveCount(1);
  await expect(target).toBeVisible();
  await search.clear();
  await expect(rows).toHaveCount(20);
  await expect(target).toHaveCount(0);
  await page.getByRole("button", { name: "More posts" }).click();
  await target.click();
  const body = page.getByLabel("Body", { exact: true });
  await expect(body).toHaveValue(oldest.body);
  await body.fill("Revised text from the second page");
  await page.getByRole("button", { name: "Update", exact: true }).click();
  await expect(page.getByText("Post updated")).toBeVisible();
  await page.reload();
  await expect(body).toHaveValue("Revised text from the second page");
});
