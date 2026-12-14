import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { configDefaults } from "vitest/config";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "VITE_");
  const apiTarget = env.VITE_API_PROXY_TARGET || "http://127.0.0.1:8000";
  return {
    plugins: [react()],
    test: {
      exclude: [...configDefaults.exclude, "e2e/**"],
    },
    server: {
      proxy: {
        "/api": {
          target: apiTarget,
          ws: true,
        },
      },
    },
  };
});
