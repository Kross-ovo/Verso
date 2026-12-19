import { defineConfig } from "@playwright/test";

const windows = process.platform === "win32";

export default defineConfig({
  testDir: "./tests",
  globalSetup: "./tests/setup.ts",
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:8041",
    channel: process.env.PLAYWRIGHT_CHANNEL || (windows ? "chrome" : undefined),
    viewport: { width: 1440, height: 960 },
    locale: "zh-CN",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
});
