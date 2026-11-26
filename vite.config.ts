/// <reference types="vitest" />
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

// `base: "/"`: the app uses BrowserRouter with deep links such as /b/{token},
// so asset URLs must be absolute. nginx serves dist at "/", and the Electron
// client serves it at the root of its app://buildcheck/ origin.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "VITE_");
  return {
    base: "/",
    plugins: [react()],
    server: {
      port: 5173,
      proxy: {
        "/api": { target: env.VITE_DEV_API || "https://localhost", changeOrigin: true, secure: false },
      },
    },
    test: {
      environment: "jsdom",
      setupFiles: ["./src/test/setup.ts"],
      css: false,
      restoreMocks: true,
    },
  };
});
