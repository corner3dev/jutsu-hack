import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": "/src",
    },
  },
  server: {
    proxy: {
      "/api": { target: "http://127.0.0.1:8000", changeOrigin: true },
      "/ws": { target: "ws://127.0.0.1:8000", ws: true },
    },
  },
  define: mode === "production" ? {
    "import.meta.env.VITE_API_BASE_URL": JSON.stringify("https://api.jutsu.zubec.xyz"),
    "import.meta.env.VITE_WS_BASE_URL": JSON.stringify("wss://api.jutsu.zubec.xyz"),
    "import.meta.env.VITE_FISHJAM_HOST": JSON.stringify("api.jutsu.zubec.xyz"),
  } : {},
}));
