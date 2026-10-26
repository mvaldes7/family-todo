import { defineConfig } from "drizzle-kit";

// Migrations always run over a direct (unpooled) connection.
// CI: throwaway postgres:17 container. Prod: gated workflow (added with the first real migration).
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: { url: process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL ?? "" },
  strict: true,
  verbose: true,
});
