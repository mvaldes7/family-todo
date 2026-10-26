// Feature flag: sign-in works only when every required env var is present.
// Missing values => the app renders a "sign-in not configured yet" state instead of crashing.
type Env = Record<string, string | undefined>;

export const AUTH_ENV = ["APP_RW_URL", "BETTER_AUTH_SECRET", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"] as const;

/** BETTER_AUTH_URL, else the stable Vercel branch URL (previews), else the deployment URL. */
export function authBaseUrl(env: Env = process.env): string | null {
  if (env.BETTER_AUTH_URL) return env.BETTER_AUTH_URL.replace(/\/$/, "");
  const host = env.VERCEL_BRANCH_URL || env.VERCEL_URL;
  return host ? `https://${host}` : null;
}

export function missingAuthEnv(env: Env = process.env): string[] {
  const missing: string[] = AUTH_ENV.filter((k) => !env[k]);
  if (!authBaseUrl(env)) missing.push("BETTER_AUTH_URL");
  return missing;
}

export function isAuthConfigured(env: Env = process.env): boolean {
  return missingAuthEnv(env).length === 0;
}
