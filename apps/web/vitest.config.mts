import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Unit tests sit next to the code they test.
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
  },
});
