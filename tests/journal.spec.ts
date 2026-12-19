import { expect, test, type Page } from "@playwright/test";

async function capture(page: Page, name: string) {
  if (!process.env.CAPTURE) return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: `.review/e2e/${name}.png`,
    animations: "disabled",
  });
}

test("切换精选、筛选分类、搜索与阅读", async ({ page }) => {
  await page.goto("/");
  const title = page.locator("h1");
  await expect(title).toHaveText("光落在混凝土上");
  await capture(page, "home");
  await page.getByRole("button", { name: "下一篇精选" }).click();
  await expect(title).toHaveText("潮水画出的线");
  await page.getByRole("button", { name: "设计", exact: true }).click();
  await expect(page.locator("h3")).toHaveCount(2);
  await page.getByRole("button", { name: "列表视图" }).click();
  await expect(page.getByText("一把椅子的背面")).toBeVisible();
  await capture(page, "list");

  await page.keyboard.press("Control+k");
  const search = page.getByRole("textbox", { name: "搜索文章" });
  await search.fill("混凝土");
  await expect(
    page.getByRole("dialog").getByText("光落在混凝土上"),
  ).toBeVisible();
  await capture(page, "search");
  await search.press("Enter");
  await expect(page).toHaveURL(/\/posts\//);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(title).toHaveText("光落在混凝土上");
  await expect(page.locator("article .prose p").first()).toBeVisible();
  await capture(page, "reader");

  await page.getByRole("link", { name: "归档" }).click();
  await expect(page.getByRole("heading", { name: "2025" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "2026" })).toBeVisible();
  await capture(page, "archive");
});

test("窄屏阅读及深色模式", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator("h1")).toHaveText("光落在混凝土上");
  const horizontalOverflow = () =>
    page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(await horizontalOverflow()).toBe(0);
  await capture(page, "mobile");
  await page.getByRole("button", { name: "深色模式" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "浅色模式" })).toBeVisible();
  await capture(page, "mobile-dark");
  await page.getByText("阅读全文").click();
  await expect(page.locator("article p").first()).toBeVisible();
  expect(await horizontalOverflow()).toBe(0);
  await capture(page, "mobile-reader");
});

async function login(page: Page) {
  await page.goto("/admin");
  await page.getByLabel("账号").fill("editor");
  await page.getByLabel("密码", { exact: true }).fill("playwright-test");
  await page.getByRole("button", { name: "登录" }).click();
  await expect(page.getByText("写文章")).toBeVisible();
}

test("不同宽度下可切换精选，返回时保留筛选和位置", async ({ page }) => {
  await page.goto("/");
  const next = page.getByRole("button", { name: "下一篇精选" });
  for (const width of [320, 375, 620, 681, 768, 820, 980, 1024, 1280, 1920]) {
    await page.setViewportSize({ width, height: 760 });
    await expect(next).toBeInViewport({ ratio: 1 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
  }
  await page.setViewportSize({ width: 375, height: 720 });
  await page.getByRole("button", { name: "摄影", exact: true }).click();
  await expect(page.locator(".entry")).toHaveCount(2);
  await page.locator(".entry").last().scrollIntoViewIfNeeded();
  const scroll = await page.evaluate(() => scrollY);
  await page.locator(".entry").last().click();
  await expect(page.locator("article")).toBeVisible();
  await page.goBack();
  await expect(page.locator(".entry")).toHaveCount(2);
  await expect
    .poll(() => page.evaluate(() => scrollY))
    .toBeGreaterThan(scroll - 40);
});

test("后台编写、预览、发布、修订、恢复与删除", async ({ page, request }) => {
  const postTitle = "桥下的灯光";
  const visibleOnSite = async () => {
    const response = await request.get("/api/posts/under-the-bridge");
    if (response.status() === 404) return undefined;
    await expect(response).toBeOK();
    return (await response.json()).body;
  };

  await login(page);
  await capture(page, "studio");
  await page.getByText("写文章").click();
  await page.getByLabel("标题", { exact: true }).fill(postTitle);
  const body = page.getByLabel("正文", { exact: true });
  await body.fill("路灯照亮了水面。");
  await page.getByLabel("文章链接").fill("under-the-bridge");
  const upload = async (name: string, photo: string) => {
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name }).click();
    const response = page.waitForResponse("/api/admin/upload");
    await (await chooser).setFiles("public/photos/" + photo + ".webp");
    const result = await response;
    expect(result.request().headers()["content-type"]).toMatch(
      /^multipart\/form-data/,
    );
    expect(result.status()).toBe(201);
    return (await result.json()).url as string;
  };
  const cover = await upload("上传封面", "coast");
  await expect(page.locator('input[type="file"]:visible')).toHaveCount(0);
  const inline = await upload("插入图片", "ridge");
  await expect(body).toHaveValue(new RegExp(inline));
  const markdown = await body.inputValue();
  await capture(page, "editor");
  await page.getByRole("button", { name: "预览" }).click();
  const images = page.locator("article img");
  await expect(images.first()).toHaveAttribute("src", cover);
  await expect(images.last()).toHaveAttribute("src", inline);
  await capture(page, "preview");
  await page.getByRole("button", { name: "编辑" }).click();
  await page.getByText("保存草稿", { exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/edit\/\d+/);
  await page.reload();
  await expect(body).toHaveValue(markdown);
  expect(await visibleOnSite()).toBeUndefined();
  await page.getByRole("button", { name: "发布", exact: true }).click();
  await expect.poll(visibleOnSite).toBe(markdown);
  await body.fill("水面上还有一艘小船。");
  await page.getByRole("button", { name: "更新" }).click();
  await expect.poll(visibleOnSite).toBe("水面上还有一艘小船。");
  await page.getByRole("link", { name: "文章管理" }).click();
  const row = page.getByRole("row").filter({ hasText: postTitle });
  const trash = async () => {
    await row.getByLabel("更多操作").click();
    await row.getByRole("button", { name: "移入回收站" }).click();
    await expect(row).toHaveCount(0);
    await page.getByRole("button", { name: /^回收站/ }).click();
    await expect(row).toBeVisible();
  };
  await trash();
  expect(await visibleOnSite()).toBeUndefined();
  await row.getByLabel("恢复为草稿").click();
  await expect(row).toHaveCount(0);
  await page.getByRole("button", { name: /^草稿/ }).click();
  await expect(row).toBeVisible();
  expect(await visibleOnSite()).toBeUndefined();
  await row.getByRole("link", { name: "编辑文章" }).click();
  await expect(body).toHaveValue("水面上还有一艘小船。");
  await page.getByRole("link", { name: "文章管理" }).click();
  await trash();
  await row.getByLabel("彻底删除").click();
  await page.getByRole("dialog").getByText("彻底删除").click();
  await expect(page.getByText(postTitle)).toHaveCount(0);
});

test("分类可点选、键盘选择、收起并直接输入新名称", async ({ page }) => {
  await login(page);
  await page.getByRole("link", { name: "写文章" }).click();
  const category = page.getByRole("combobox", { name: "分类" });
  await category.click();
  for (const name of ["设计", "摄影", "建筑", "随笔"]) {
    await expect(page.getByRole("option", { name })).toBeVisible();
  }
  await capture(page, "category-options");
  await page.getByRole("option", { name: "摄影" }).click();
  await expect(category).toHaveValue("摄影");
  await expect(category).toHaveAttribute("aria-expanded", "false");
  await category.click();
  await expect(category).toHaveAttribute("aria-expanded", "true");
  await category.press("Escape");
  await expect(category).toHaveAttribute("aria-expanded", "false");
  await expect(category).toHaveValue("摄影");
  await category.fill("");
  await category.press("ArrowDown");
  await category.press("Enter");
  await expect(category).toHaveValue(/^(设计|摄影|建筑|随笔)$/);
  await category.fill("城市观察");
  await category.press("Tab");
  await expect(category).toHaveValue("城市观察");
  await page.getByLabel("预览").click();
  await expect(page.locator("article header")).toContainText("城市观察");
});

test("预览和阅读页保留段首缩进、连续空格与换行", async ({ page }) => {
  await login(page);
  await page.getByRole("link", { name: "写文章" }).click();
  await page.getByLabel("标题", { exact: true }).fill("光影之间");
  await page
    .getByLabel("正文", { exact: true })
    .fill("  光   与 **影**\n  在  墙上");
  const checkSpacing = async () => {
    const prose = page.locator("article .prose");
    await expect(prose.locator("strong")).toHaveText("影");
    // Playwright 的 toHaveText 会合并空白，直接核对浏览器排版后的文本。
    expect((await prose.innerText()).replaceAll("\u00a0", " ")).toBe(
      "  光   与 影\n  在  墙上",
    );
  };
  await page.getByLabel("预览").click();
  await checkSpacing();
  await capture(page, "spacing-preview");
  const created = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/admin/posts") && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "发布", exact: true }).click();
  const post = await (await created).json();
  await expect(page).toHaveURL("/admin/edit/" + post.id);
  await page.goto("/posts/" + post.slug);
  await checkSpacing();
  await capture(page, "spacing-reader");
});

test("段首四空格不变为代码，列表和围栏代码块保留格式", async ({ page }) => {
  await login(page);
  await page.getByRole("link", { name: "写文章" }).click();
  await page
    .getByLabel("正文", { exact: true })
    .fill(
      [
        "    **第一行**  正文  ",
        "    第二行",
        "",
        "　　全角缩进",
        "",
        "- 一级",
        "  - 二级",
        "",
        "```js",
        "    const x = 1;",
        "```",
      ].join("\n"),
    );
  await page.getByLabel("预览").click();
  const prose = page.locator("article .prose");
  await expect(prose.locator("p")).toHaveCount(2);
  expect(await prose.locator("p").first().innerText()).toBe(
    "    第一行  正文\n    第二行",
  );
  expect(await prose.locator("p").last().innerText()).toBe("　　全角缩进");
  await expect(prose.locator("ul ul li")).toHaveText("二级");
  expect(await prose.locator("pre code").textContent()).toBe(
    "    const x = 1;\n",
  );
});

test("手机端编辑、刷新恢复与 Markdown 预览", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await login(page);
  await capture(page, "mobile-studio");
  await page.getByRole("link", { name: "写文章" }).click();
  const title = page.getByLabel("标题", { exact: true });
  await title.fill("潮汐");
  const body = page.getByLabel("正文", { exact: true });
  await body.fill("冬日海风");
  await body.selectText();
  await page.getByLabel("粗体").click();
  await expect(body).toHaveValue("**冬日海风**");
  await capture(page, "mobile-editor");
  await page.getByLabel("文章设置").click();
  const field = page.getByRole("combobox", { name: "分类" });
  await field.click();
  await expect(page.getByRole("option", { name: "设计" })).toBeInViewport();
  await capture(page, "mobile-categories");
  await field.press("Escape");
  await expect(field).toBeVisible();
  await page.getByLabel("分类").fill("生活");
  await capture(page, "mobile-panel");
  await page.getByLabel("关闭设置").click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.reload();
  await expect(title).toHaveValue("潮汐");
  await page.getByLabel("预览").click();
  await expect(page.locator("article strong")).toHaveText("冬日海风");
  await expect(page.locator("article header")).toContainText("生活");
});

test("站点设置同步到前台，退出登录后后台受保护", async ({ page }) => {
  await login(page);
  await page.getByRole("link", { name: "站点设置" }).click();
  await page.getByLabel("站点名称").fill("间页试刊");
  await page.getByLabel("联系邮箱").fill("editor@example.com");
  await page.getByLabel("关于页面").fill("**关于新一期**");
  await capture(page, "settings");
  await page.getByRole("button", { name: "保存更改" }).click();
  await expect(page.getByText("站点设置已保存")).toBeVisible();
  await page.getByLabel("退出登录").click();
  await expect(page.getByLabel("账号")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("账号")).toBeVisible();
  await page.goto("/about");
  await expect(page.locator("h1")).toHaveText("关于间页试刊");
  await expect(page.locator("strong")).toHaveText("关于新一期");
  await expect(
    page.getByRole("link", { name: "editor@example.com" }),
  ).toHaveAttribute("href", "mailto:editor@example.com");
});
