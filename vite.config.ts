import { defineConfig } from "vite";

export default defineConfig({
  server: {
    port: 5173,
    proxy: {
      "/tc": {
        target: "https://technocore.chat",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/tc/, "") || "/",
      },
    },
  },
});
