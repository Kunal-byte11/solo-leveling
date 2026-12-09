import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";
import path from "node:path";

// Tests that talk to the real Supabase project. Run with: npm run test:live
// They sign in as the two throwaway TEST_USER_* accounts from .env.local.
export default defineConfig(({ mode }) => ({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    environment: "node",
    include: ["src/**/*.live.test.ts"],
    env: loadEnv(mode, process.cwd(), ""),
    testTimeout: 30_000,
    fileParallelism: false,
  },
}));
