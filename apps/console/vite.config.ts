import { defineConfig } from "vite";
import prefresh from "@prefresh/vite";

export default defineConfig({
  plugins: [prefresh()],
  esbuild: { jsx: "automatic", jsxImportSource: "preact" },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
  server: {
    proxy: { "/api": "http://localhost:3000" },
  },
});
