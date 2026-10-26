// Better Auth instance factory (no Next imports, so tests can build one against CI Postgres).
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { drizzle } from "drizzle-orm/node-postgres";
import type { Pool } from "pg";
import * as schema from "../../db/schema.ts";

export type AuthOptions = {
  pool: Pool;
  secret: string;
  baseURL: string;
  google: { clientId: string; clientSecret: string };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  plugins?: any[];
};

export function createAuth(o: AuthOptions) {
  const db = drizzle(o.pool, { schema });
  return betterAuth({
    appName: "Family To-Do",
    secret: o.secret,
    baseURL: o.baseURL,
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: { user: schema.user, session: schema.session, account: schema.account, verification: schema.verification },
    }),
    socialProviders: { google: { clientId: o.google.clientId, clientSecret: o.google.clientSecret, prompt: "select_account" } },
    session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24 },
    // Trust Vercel preview URLs for this project only, in addition to baseURL.
    trustedOrigins: ["https://*-michaelvaldes07-8585.vercel.app"],
    advanced: { useSecureCookies: o.baseURL.startsWith("https://") },
    plugins: o.plugins ?? [],
  });
}
export type Auth = ReturnType<typeof createAuth>;
