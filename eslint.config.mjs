import { fixupConfigRules } from "@eslint/compat";
import next from "@next/eslint-plugin-next";
import { defineConfig, globalIgnores } from "eslint/config";
import a11y from "eslint-plugin-jsx-a11y";
import react from "eslint-plugin-react";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

/**
 * Deliberately a short config.
 *
 * The plugins are wired directly rather than through `eslint-config-next`, the
 * package Next recommends. That one picks six of the accessibility rules and
 * reports them as warnings, where this enables the whole recommended set as
 * errors, and it brings an import plugin with two resolvers that nothing here
 * needs. Naming the four plugins costs a few lines and states what is enabled
 * instead of hiding it behind one import.
 *
 * Rules are enabled here only where a rule can actually express the invariant.
 * Two of this project's conventions are NOT enforced here, on purpose:
 *
 *  - "no literal hex colour in a component" would fire on globals.css and on
 *    the chart series definitions, where hex values are correct. A rule that
 *    needs constant suppression teaches people to suppress rules.
 *  - "no raw stored minor-unit integer in a template" is a type problem, and
 *    the branded `MinorUnits` type already handles it better than a linter
 *    could.
 *
 * Both remain documented in CLAUDE.md, marked as not automated. See the
 * engineering-standards spec: an invariant that cannot be a rule stays written
 * down rather than being quietly dropped.
 */
export default defineConfig(
  globalIgnores([
    ".next/**",
    // Build output, not source: bundled third-party code would otherwise be
    // reported as this project's lint failures.
    "dist/**",
    "drizzle/**",
    "data/**",
    "docs/design_handoff_preisalarm/**",
    "next-env.d.ts",
  ]),

  // `core-web-vitals` is `recommended` plus the rules Next treats as errors
  // rather than warnings. Neither knows the server/client boundary: a component
  // that imports the database from the browser's side is caught by `pnpm build`.
  next.configs["core-web-vitals"],

  // React and the rules of hooks. `no-unescaped-entities` from the React
  // plugin is not decoration: it caught a German closing quote written as a
  // plain `"` in a component, at build time.
  //
  // Its last release predates ESLint 10 and calls methods that are gone since;
  // the wrapper, from ESLint itself, puts them back.
  ...fixupConfigRules([
    react.configs.flat.recommended,
    react.configs.flat["jsx-runtime"],
  ]),
  // `configs.flat` is a container of the flat variants; the top-level
  // `recommended` and `recommended-latest` are still eslintrc-shaped.
  reactHooks.configs.flat["recommended-latest"],
  a11y.flatConfigs.recommended,

  {
    // The React plugin wants to be told, or it warns on every file.
    settings: { react: { version: "detect" } },
  },

  tseslint.configs.recommended,

  {
    files: ["**/*.ts", "**/*.tsx"],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // Unused code is the failure this project actually had: two exports were
      // written and never wired up. Underscore-prefixed names stay allowed,
      // since destructuring-to-omit is used deliberately.
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
          destructuredArrayIgnorePattern: "^_",
          ignoreRestSiblings: true,
        },
      ],

      // TypeScript checks JSX attributes, and knows newer ones than this list
      // does: it rejects `closedby` on a dialog.
      "react/no-unknown-property": "off",

      // A dropped promise in a Server Action surfaces as a silent no-op, which
      // is the exact failure mode the mutation layer was designed against.
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": [
        "error",
        { checksVoidReturn: { attributes: false } },
      ],

      // Type-only imports must be erasable: verbatimModuleSyntax is what keeps
      // a type import from a view module out of a client bundle.
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "type-imports", fixStyle: "inline-type-imports" },
      ],
    },
  },

  {
    // Tests reach into internals and use non-null assertions deliberately.
    files: ["tests/**/*.ts"],
    rules: {
      "@typescript-eslint/no-non-null-assertion": "off",
    },
  },
);
