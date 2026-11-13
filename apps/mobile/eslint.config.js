// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require("eslint/config");
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  {
    rules: {
      // CLAUDE.md: TypeScript strict, no `any`.
      "@typescript-eslint/no-explicit-any": "error",
    },
  },
  {
    ignores: ["dist/*", ".expo/*"],
  },
]);
