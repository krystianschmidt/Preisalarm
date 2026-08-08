import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

import next from "@next/eslint-plugin-next";
import a11y from "eslint-plugin-jsx-a11y";
import react from "eslint-plugin-react";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

/**
 * Deliberately a short config.
 *
 * The plugins are wired directly rather than through `eslint-config-next`.
 * That package is still written in the old eslintrc format, so using it from a
 * flat config requires `FlatCompat` — which crashes with
 * "Converting circular structure to JSON" as soon as the plugins it pulls in
 * expose a flat config of their own. `@eslint/eslintrc` 3.3.6 is the newest
 * release and does not fix it, so the shim is the problem, not the version.
 *
 * Wiring the four plugins directly costs a few lines and removes the layer
 * entirely. It also makes this file state what is enabled instead of hiding it
 * behind one `extends`.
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
export default tseslint.config(
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      // Build output, not source: bundled third-party code would otherwise be
      // reported as this project's lint failures.
      "dist/**",
      "drizzle/**",
      "data/**",
      "docs/design_handoff_preisalarm/**",
      "next-env.d.ts",
    ],
  },

  // The Next rules, including the server/client boundary checks this project
  // depends on. `core-web-vitals` is `recommended` plus the rules Next treats
  // as errors rather than warnings.
  //
  // In plugin v16 this key holds the flat config; the eslintrc one moved to
  // `core-web-vitals-legacy`. In v15 it was the other way round, under
  // `flatConfig`.
  next.configs["core-web-vitals"],

  // React and the rules of hooks. `no-unescaped-entities` from the React
  // plugin is not decoration: it caught a German closing quote written as a
  // plain `"` in a component, at build time.
  react.configs.flat.recommended,
  react.configs.flat["jsx-runtime"],
  // `configs.flat` is a container of the flat variants; the top-level
  // `recommended` and `recommended-latest` are still eslintrc-shaped.
  reactHooks.configs.flat["recommended-latest"],

  {
    // jsx-a11y has no flat config yet, so it is assembled by hand — the
    // alternative would be reintroducing the compat shim for one plugin.
    plugins: { "jsx-a11y": a11y },
    rules: a11y.configs.recommended.rules,
  },

  {
    // The React plugin wants to be told, or it warns on every file.
    settings: { react: { version: "detect" } },
  },

  ...tseslint.configs.recommended,

  {
    files: ["**/*.ts", "**/*.tsx"],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: dirname(fileURLToPath(import.meta.url)),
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
