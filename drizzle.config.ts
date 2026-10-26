import { defineConfig } from "drizzle-kit";

// Only drizzle-kit loads this file; the app, lint, typecheck and build never import it.
// Migrations always run over a direct (unpooled) connection.
// CI: throwaway postgres:17 container. Prod: gated workflow (added with the first real migration).
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) {
  throw new Error(
    "drizzle.config.ts: set DATABASE_URL_UNPOOLED (preferred, direct connection) or DATABASE_URL before running drizzle-kit.",
  );
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: { url },
  strict: true,
  verbose: true,
});
