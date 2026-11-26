/// <reference types="vitest" />
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

// `base: "./"` keeps asset URLs relative so the same build works both behind
// nginx and when loaded by Electron from the local file system.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "VITE_");
  return {
    base: "./",
    plugins: [react()],
    server: {
      port: 5173,
      proxy: {
        "/api": { target: env.VITE_DEV_API || "https://localhost", changeOrigin: true, secure: false },
      },
    },
    test: {
      environment: "node",
    },
  };
});
