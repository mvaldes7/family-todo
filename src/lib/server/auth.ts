import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { nextCookies } from "better-auth/next-js";
import { authBaseUrl, isAuthConfigured } from "../config.ts";
import { getPool } from "./db.ts";
import { createAuth, type Auth } from "./auth-core.ts";

let auth: Auth | null = null;

/** null when sign-in isn't configured yet (missing env). */
export function getAuth(): Auth | null {
  if (!isAuthConfigured()) return null;
  auth ??= createAuth({
    pool: getPool(),
    secret: process.env.BETTER_AUTH_SECRET!,
    baseURL: authBaseUrl()!,
    google: { clientId: process.env.GOOGLE_CLIENT_ID!, clientSecret: process.env.GOOGLE_CLIENT_SECRET! },
    plugins: [nextCookies()],
  });
  return auth;
}

export type SessionUser = { id: string; name: string; email: string };

/** Deduped per request (React cache). */
export const getSessionUser = cache(async function getSessionUser(): Promise<SessionUser | null> {
  const a = getAuth();
  if (!a) return null;
  const s = await a.api.getSession({ headers: await headers() });
  return s ? { id: s.user.id, name: s.user.name, email: s.user.email } : null;
});
