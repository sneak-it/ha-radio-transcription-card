import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import globals from "globals";

export default defineConfig([
  { ignores: [".superpowers/", "plans/"] },
  js.configs.recommended,
  {
    files: ["**/*.js"],
    // Classic browser scripts, not modules.
    languageOptions: { sourceType: "script", globals: globals.browser },
  },
]);
