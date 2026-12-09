import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    globals: true,
    // The first test in a file pays for loading the roadmap data and the screens, and files run in parallel.
    // Under load that took 5.3 s against the default 5 s. Real hangs still fail, just after 20 s.
    testTimeout: 20_000,
    hookTimeout: 30_000,
    exclude: ["**/node_modules/**", "**/*.live.test.ts"],
  },
});
