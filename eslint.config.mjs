import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Data access boundary: app code and src/lib/data reach the DB only through
  // src/lib/server/data.ts (withFamily / withSessionUser), which takes identity from the session.
  {
    files: ["src/**/*.{ts,tsx,js,jsx,mjs}"],
    ignores: ["src/lib/server/**", "src/db/**"],
    rules: {
      "no-restricted-imports": ["error", {
        paths: [{ name: "pg", message: "No raw database access here; use withFamily() from @/lib/server/data." }],
        patterns: [
          { group: ["**/server/db", "**/server/db.ts", "@/lib/server/db"], message: "No raw database access here; use withFamily() from @/lib/server/data." },
          { group: ["**/db/with-user", "**/db/with-user.ts", "@/db/with-user"], allowTypeImports: true, message: "Use withFamily() from @/lib/server/data instead of withUser()." },
        ],
      }],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "workers/**/.wrangler/**",
    "workers/**/worker-configuration.d.ts",
  ]),
]);

export default eslintConfig;
