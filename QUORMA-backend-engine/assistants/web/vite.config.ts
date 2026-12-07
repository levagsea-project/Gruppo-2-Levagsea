import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Dev: the page on :5173, the lorekeeper on :8090 behind the proxy (same origin, so no CORS_ORIGINS needed).
// Build: static files in dist/, served by the lorekeeper (lorekeeper/core/http.py, WEB_DIR) at / or under a prefix
// (/assistant behind the site's proxy): relative asset URLs, resolved by the <base href> the server adds.
export default defineConfig({
  base: "./",
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: { "/api": "http://127.0.0.1:8090", "/health": "http://127.0.0.1:8090" },
  },
  build: { outDir: "dist", sourcemap: false, assetsInlineLimit: 0 },
});
