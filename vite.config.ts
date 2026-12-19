import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: Object.fromEntries(
      ["/api", "/feed.xml", "/uploads", "/sitemap.xml"].map((p) => [
        p,
        "http://127.0.0.1:8000",
      ]),
    ),
  },
  build: { assetsInlineLimit: 2048 },
});
