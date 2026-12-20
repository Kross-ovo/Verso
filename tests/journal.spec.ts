import { expect, test, type Page } from "@playwright/test";

async function capture(page: Page, name: string) {
  if (!process.env.CAPTURE) return;
  await page.evaluate(async () => {
    await document.fonts.ready;
    const visible = Array.from(document.images).filter((img) => {
      const rect = img.getBoundingClientRect();
      return rect.top < innerHeight && rect.bottom > 0;
    });
    await Promise.allSettled(visible.map((img) => img.decode()));
  });
  await page.screenshot({
    path: `.review/e2e/${name}.png`,
    animations: "disabled",
  });
}

async function expectEnglish(page: Page) {
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  const text = await page.evaluate(() => [
    document.title,
    document.body.innerText,
    ...Array.from(
      document.querySelectorAll(
        "[aria-label], [placeholder], [title], img[alt]",
      ),
      (el) =>
        ["aria-label", "placeholder", "title", "alt"]
          .map((key) => el.getAttribute(key))
          .join(" "),
    ),
  ]);
  expect(text.join("\n")).not.toMatch(/\p{Script=Han}/u);
}

test("Browse featured posts, filter the journal, search and read", async ({
  page,
}) => {
  await page.goto("/");
  const title = page.locator("h1");
  const cover = page.locator(".feature img");
  await expect(title).toHaveText("Where Light Meets Concrete");
  await expect(cover).toHaveAttribute("src", "/photos/concrete.webp");
  await expect(cover).toBeVisible();
  await expectEnglish(page);
  await capture(page, "home");
  await page.getByRole("button", { name: "Next feature", exact: true }).click();
  await expect(title).toHaveText("A Line of Foam");
  await expect(cover).toHaveAttribute("src", "/photos/coast.webp");
  await expect(cover).toBeVisible();
  await page.getByRole("button", { name: "Design", exact: true }).click();
  await expect(page.locator("h3")).toHaveCount(2);
  await page.getByRole("button", { name: "List view" }).click();
  await expect(
    page.getByRole("heading", { name: "The Back of a Chair" }),
  ).toBeVisible();
  await capture(page, "list");

  await page.keyboard.press("Control+k");
  const search = page.getByRole("textbox", { name: "Search articles" });
  await search.fill("Where Light Meets Concrete");
  await expect(
    page.getByRole("dialog").getByText("Where Light Meets Concrete"),
  ).toBeVisible();
  await expectEnglish(page);
  await capture(page, "search");
  await search.press("Enter");
  await expect(page).toHaveURL(/\/posts\//);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(title).toHaveText("Where Light Meets Concrete");
  await expect(page.locator("article .prose p").first()).toBeVisible();
  await expectEnglish(page);
  await capture(page, "reader");

  await page.getByRole("link", { name: "Archive", exact: true }).click();
  await expect(page.getByRole("heading", { name: "2025" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "2026" })).toBeVisible();
  await expectEnglish(page);
  await capture(page, "archive");
});

test("All nine sample articles and site details are in English", async ({
  request,
}) => {
  const listing = await (await request.get("/api/posts")).json();
  expect(listing.total).toBe(9);
  expect(listing.items).toHaveLength(9);
  const site = await (await request.get("/api/site")).json();
  expect(site.name).toBe("Verso");
  expect(JSON.stringify(site)).not.toMatch(/\p{Script=Han}/u);
  for (const post of listing.items) {
    const detail = await request.get("/api/posts/" + post.slug);
    await expect(detail).toBeOK();
    const article = await detail.json();
    expect(article.body).toMatch(/[A-Za-z]/);
    expect(JSON.stringify(article)).not.toMatch(/\p{Script=Han}/u);
  }
});

async function hideCovers(page: Page, hideFeatures = false) {
  // Only change this browser's initial data, preserving the shared test database.
  await page.route("/", async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(
      /(<script type="application\/json" id="journal-data">)(.*?)(<\/script>)/,
      (_, open, raw, close) => {
        const data = JSON.parse(raw);
        if (hideFeatures) data.listing.featured = [];
        for (const post of [...data.listing.items, ...data.listing.featured])
          post.cover = "";
        return open + JSON.stringify(data) + close;
      },
    );
    await route.fulfill({ response, body });
  });
}

test("A journal without features or photographs opens directly on the entries", async ({
  page,
}) => {
  await hideCovers(page, true);
  await page.goto("/");
  await expect(page.locator(".entry .plate")).toHaveCount(9);
  await expect(page.locator(".feature")).toHaveCount(0);
  await expect(page.locator("h1")).toHaveText("Latest entries");
  await capture(page, "entries");
  await page.getByRole("button", { name: "List view" }).click();
  await expect(page.locator(".rows .plate")).toHaveCount(9);
  await expectEnglish(page);
});

test("The journal is usable with no covers and with image requests offline", async ({
  page,
}) => {
  await hideCovers(page);
  await page.goto("/");
  const illustration = page.locator(".feature .print");
  await expect(illustration).toBeVisible();
  await expect(page.locator(".entry")).toHaveCount(9);
  await expect(page.locator('main img[src^="/photos/"]')).toHaveCount(0);
  await expect(page.locator(".entry .plate")).toHaveCount(9);
  await capture(page, "coverless");
  await page.getByRole("button", { name: "Previous feature" }).click();
  await expect(page.locator("h1")).toHaveText("Half a Day in the Cedars");
  await capture(page, "ridges");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("h1")).toHaveText("Where Light Meets Concrete");
  await page.getByRole("button", { name: "Next feature", exact: true }).click();
  await expect(page.locator("h1")).toHaveText("A Line of Foam");
  await page.setViewportSize({ width: 375, height: 812 });
  await capture(page, "coverless-mobile");
  await page.getByText("Read article", { exact: true }).click();
  await expect(page.locator("article h1")).toHaveText("A Line of Foam");

  await page.unroute("/");
  await page.route("**/photos/*.webp", (route) => route.abort());
  await page.goto("/");
  await expect(illustration).toBeVisible();
  await expect(page.locator(".entry")).toHaveCount(9);
  await page.locator(".entry").first().scrollIntoViewIfNeeded();
  await expect(
    page.locator(".entry").first().locator('img[src^="/photos/"]'),
  ).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    375,
  );
  await page.locator(".entry").first().click();
  await expect(page.locator("article h1")).toHaveText("The Back of a Chair");
  await expect(page.locator("article .prose p").first()).toBeVisible();
});

test("Read on a narrow screen in dark mode", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator("h1")).toHaveText("Where Light Meets Concrete");
  const horizontalOverflow = () =>
    page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(await horizontalOverflow()).toBe(0);
  await capture(page, "mobile");
  await page.getByRole("button", { name: "Dark mode" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Light mode" })).toBeVisible();
  await capture(page, "mobile-dark");
  await page.getByText("Read article", { exact: true }).click();
  await expect(page.locator("article p").first()).toBeVisible();
  expect(await horizontalOverflow()).toBe(0);
  await capture(page, "mobile-reader");
});

async function login(page: Page) {
  await page.goto("/admin");
  await expect(page.getByLabel("Username", { exact: true })).toBeVisible();
  await expectEnglish(page);
  await page.getByLabel("Username", { exact: true }).fill("editor");
  await page.getByLabel("Password", { exact: true }).fill("playwright-test");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("link", { name: "New post" })).toBeVisible();
}

test("Feature controls fit across screen sizes and Back restores the filter and scroll position", async ({
  page,
}) => {
  await page.goto("/");
  const next = page.getByRole("button", { name: "Next feature", exact: true });
  for (const width of [320, 375, 620, 681, 768, 820, 980, 1024, 1280, 1920]) {
    await page.setViewportSize({ width, height: 760 });
    await expect(next).toBeInViewport({ ratio: 1 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
  }
  await page.setViewportSize({ width: 375, height: 720 });
  await page.getByRole("button", { name: "Photography", exact: true }).click();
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

test("Write, preview, publish, revise, restore and delete a post", async ({
  page,
  request,
}) => {
  const postTitle = "Lights Beneath the Bridge";
  const visibleOnSite = async () => {
    const response = await request.get("/api/posts/under-the-bridge");
    if (response.status() === 404) return undefined;
    await expect(response).toBeOK();
    return (await response.json()).body;
  };

  await login(page);
  await expectEnglish(page);
  await capture(page, "studio");
  await page.getByRole("link", { name: "New post" }).click();
  await page.getByLabel("Title", { exact: true }).fill(postTitle);
  const body = page.getByLabel("Body", { exact: true });
  await body.fill("Streetlights lit up the water.");
  await page.getByLabel("Slug", { exact: true }).fill("under-the-bridge");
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
  const cover = await upload("Upload cover", "coast");
  await expect(page.locator('input[type="file"]:visible')).toHaveCount(0);
  const inline = await upload("Insert image", "ridge");
  await expect(body).toHaveValue(new RegExp(inline));
  const markdown = await body.inputValue();
  await expectEnglish(page);
  await capture(page, "editor");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const images = page.locator("article img");
  await expect(images.first()).toHaveAttribute("src", cover);
  await expect(images.last()).toHaveAttribute("src", inline);
  await capture(page, "preview");
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByText("Save draft", { exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/edit\/\d+/);
  await page.reload();
  await expect(body).toHaveValue(markdown);
  expect(await visibleOnSite()).toBeUndefined();
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect.poll(visibleOnSite).toBe(markdown);
  await body.fill("A small boat was still afloat.");
  await page.getByRole("button", { name: "Update", exact: true }).click();
  await expect.poll(visibleOnSite).toBe("A small boat was still afloat.");
  await page.getByRole("link", { name: "Back to posts" }).click();
  const row = page.getByRole("row").filter({ hasText: postTitle });
  const trash = async () => {
    await row.getByLabel("More actions").click();
    await row.getByRole("button", { name: "Move to trash" }).click();
    await expect(row).toHaveCount(0);
    await page.getByRole("button", { name: /^Trash/ }).click();
    await expect(row).toBeVisible();
  };
  await trash();
  expect(await visibleOnSite()).toBeUndefined();
  await row.getByLabel("Restore as draft").click();
  await expect(row).toHaveCount(0);
  await page.getByRole("button", { name: /^Drafts/ }).click();
  await expect(row).toBeVisible();
  expect(await visibleOnSite()).toBeUndefined();
  await row.getByRole("link", { name: "Edit post", exact: true }).click();
  await expect(body).toHaveValue("A small boat was still afloat.");
  await page.getByRole("link", { name: "Back to posts" }).click();
  await trash();
  await row.getByLabel("Delete permanently").click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete permanently" })
    .click();
  await expect(page.getByText(postTitle)).toHaveCount(0);
});

test("Select categories by mouse or keyboard, dismiss the list and create a category", async ({
  page,
}) => {
  await login(page);
  await page.getByRole("link", { name: "New post" }).click();
  const category = page.getByRole("combobox", {
    name: "Category",
    exact: true,
  });
  await category.click();
  for (const name of ["Design", "Photography", "Architecture", "Essays"]) {
    await expect(page.getByRole("option", { name })).toBeVisible();
  }
  await capture(page, "category-options");
  await page.getByRole("option", { name: "Photography" }).click();
  await expect(category).toHaveValue("Photography");
  await expect(category).toHaveAttribute("aria-expanded", "false");
  await category.click();
  await expect(category).toHaveAttribute("aria-expanded", "true");
  await category.press("Escape");
  await expect(category).toHaveAttribute("aria-expanded", "false");
  await expect(category).toHaveValue("Photography");
  await category.fill("");
  await category.press("ArrowDown");
  await category.press("Enter");
  await expect(category).toHaveValue(
    /^(Design|Photography|Architecture|Essays)$/,
  );
  await category.fill("City Notes");
  await category.press("Tab");
  await expect(category).toHaveValue("City Notes");
  await page.getByLabel("Preview", { exact: true }).click();
  await expect(page.locator("article header")).toContainText("City Notes");
});

test("Preserve indentation, runs of spaces and line breaks in previews and published articles", async ({
  page,
}) => {
  await login(page);
  await page.getByRole("link", { name: "New post" }).click();
  await page
    .getByLabel("Title", { exact: true })
    .fill("Between Light and Shadow");
  await page
    .getByLabel("Body", { exact: true })
    .fill("  Light   and **shadow**\n  on  the wall");
  const checkSpacing = async () => {
    const prose = page.locator("article .prose");
    await expect(prose.locator("strong")).toHaveText("shadow");
    // Use innerText because toHaveText normalizes whitespace.
    expect((await prose.innerText()).replaceAll("\u00a0", " ")).toBe(
      "  Light   and shadow\n  on  the wall",
    );
  };
  await page.getByLabel("Preview", { exact: true }).click();
  await checkSpacing();
  await capture(page, "spacing-preview");
  const created = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/admin/posts") && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  const post = await (await created).json();
  await expect(page).toHaveURL("/admin/edit/" + post.id);
  await page.goto("/posts/" + post.slug);
  await checkSpacing();
  await capture(page, "spacing-reader");
});

test("Keep indented prose, nested lists and fenced code distinct", async ({
  page,
}) => {
  await login(page);
  await page.getByRole("link", { name: "New post" }).click();
  await page
    .getByLabel("Body", { exact: true })
    .fill(
      [
        "    **First line**  text  ",
        "    Second line",
        "",
        "　　Full-width indentation",
        "",
        "- Parent",
        "  - Child",
        "",
        "```js",
        "    const x = 1;",
        "```",
      ].join("\n"),
    );
  await page.getByLabel("Preview", { exact: true }).click();
  const prose = page.locator("article .prose");
  await expect(prose.locator("p")).toHaveCount(2);
  expect(await prose.locator("p").first().innerText()).toBe(
    "    First line  text\n    Second line",
  );
  expect(await prose.locator("p").last().innerText()).toBe(
    "　　Full-width indentation",
  );
  await expect(prose.locator("ul ul li")).toHaveText("Child");
  expect(await prose.locator("pre code").textContent()).toBe(
    "    const x = 1;\n",
  );
});

test("Edit on mobile, recover a draft after reloading and preview Markdown", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await login(page);
  await capture(page, "mobile-studio");
  await page.getByRole("link", { name: "New post" }).click();
  const title = page.getByLabel("Title", { exact: true });
  await title.fill("Tides");
  const body = page.getByLabel("Body", { exact: true });
  await body.fill("Winter sea breeze");
  await body.selectText();
  await page.getByLabel("Bold", { exact: true }).click();
  await expect(body).toHaveValue("**Winter sea breeze**");
  await capture(page, "mobile-editor");
  await page.getByLabel("Post settings", { exact: true }).click();
  const field = page.getByRole("combobox", { name: "Category", exact: true });
  await field.click();
  await expect(page.getByRole("option", { name: "Design" })).toBeInViewport();
  await capture(page, "mobile-categories");
  await field.press("Escape");
  await expect(field).toBeVisible();
  await page.getByLabel("Category", { exact: true }).fill("Life");
  await capture(page, "mobile-panel");
  await page.getByLabel("Close settings", { exact: true }).click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.reload();
  await expect(title).toHaveValue("Tides");
  await page.getByLabel("Preview", { exact: true }).click();
  await expect(page.locator("article strong")).toHaveText("Winter sea breeze");
  await expect(page.locator("article header")).toContainText("Life");
});

test("Public pages reflect site settings and signing out protects the dashboard", async ({
  page,
}) => {
  await login(page);
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await page.getByLabel("Site name", { exact: true }).fill("Verso Review");
  await page.getByLabel("Contact email").fill("editor@example.com");
  await page.getByLabel("About page").fill("**About this issue**");
  await expectEnglish(page);
  await capture(page, "settings");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Settings saved")).toBeVisible();
  await page.getByLabel("Sign out", { exact: true }).click();
  await expect(page.getByLabel("Username", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Username", { exact: true })).toBeVisible();
  await page.goto("/about");
  await expect(page.locator("h1")).toHaveText("About Verso Review");
  await expectEnglish(page);
  await expect(page.locator("strong")).toHaveText("About this issue");
  await expect(
    page.getByRole("link", { name: "editor@example.com" }),
  ).toHaveAttribute("href", "mailto:editor@example.com");
});
