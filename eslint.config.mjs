import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

import { FlatCompat } from "@eslint/eslintrc";
import tseslint from "typescript-eslint";

const compat = new FlatCompat({
  baseDirectory: dirname(fileURLToPath(import.meta.url)),
});

/**
 * Deliberately a short config.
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
      "drizzle/**",
      "data/**",
      "docs/design_handoff_preisalarm/**",
      "next-env.d.ts",
    ],
  },

  // next/core-web-vitals brings the React, hooks and Next rules, including
  // the server/client boundary checks this project depends on.
  ...compat.extends("next/core-web-vitals"),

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
