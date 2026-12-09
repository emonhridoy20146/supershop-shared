import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  // assets/ holds the brand files and the Node script that builds them, not package source
  { ignores: ["dist/**", "assets/**"] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "no-console": ["error", { allow: ["error", "warn"] }],
    },
  },
);
