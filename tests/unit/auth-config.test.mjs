import { test } from "node:test";
import assert from "node:assert/strict";
import { isAuthConfigured, missingAuthEnv, authBaseUrl } from "../../src/lib/config.ts";
import { cleanColor, cleanName, isPlausibleToken, safeNext, ValidationError, DEFAULT_COLORS } from "../../src/lib/validate.ts";
import { hashToken, newInviteToken } from "../../src/lib/family.ts";
import { buildCsp, securityHeaders } from "../../src/lib/security-headers.ts";

const full = { APP_RW_URL: "postgres://app_rw@h/db", BETTER_AUTH_SECRET: "s", BETTER_AUTH_URL: "https://x.test/", GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "sec" };

test("sign-in is off until every env var is present", () => {
  assert.equal(isAuthConfigured({}), false);
  assert.deepEqual(missingAuthEnv({}).sort(), ["APP_RW_URL", "BETTER_AUTH_SECRET", "BETTER_AUTH_URL", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"]);
  assert.equal(isAuthConfigured(full), true);
  assert.equal(isAuthConfigured({ ...full, GOOGLE_CLIENT_SECRET: "" }), false);
});

test("base URL: explicit, then Vercel branch URL, then deployment URL", () => {
  assert.equal(authBaseUrl(full), "https://x.test");
  assert.equal(authBaseUrl({ VERCEL_BRANCH_URL: "b.vercel.app", VERCEL_URL: "d.vercel.app" }), "https://b.vercel.app");
  assert.equal(authBaseUrl({ VERCEL_URL: "d.vercel.app" }), "https://d.vercel.app");
  assert.equal(authBaseUrl({}), null);
});

test("defaults: Mike blue, wife pink", () => {
  assert.equal(DEFAULT_COLORS.mike, "#3b7bf6");
  assert.equal(DEFAULT_COLORS.wife, "#ec4f9a");
});

test("validators", () => {
  assert.equal(cleanName("  Mike   V ", "n"), "Mike V");
  assert.throws(() => cleanName("", "n"), ValidationError);
  assert.throws(() => cleanName("x".repeat(41), "n"), ValidationError);
  assert.equal(cleanColor("#3B7BF6"), "#3b7bf6");
  assert.throws(() => cleanColor("red"), ValidationError);
  assert.equal(safeNext("/invite/abc"), "/invite/abc");
  for (const bad of ["//evil.test", "https://evil.test", "/\\evil", undefined]) assert.equal(safeNext(bad), "/");
});

test("invite tokens: 256-bit base64url, stored only as sha256 hex", () => {
  const t = newInviteToken();
  assert.ok(isPlausibleToken(t));
  assert.notEqual(newInviteToken(), t);
  assert.match(hashToken(t), /^[0-9a-f]{64}$/);
  assert.equal(hashToken("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal(isPlausibleToken("short"), false);
});

test("CSP: locked down in prod, Vercel toolbar only on previews", () => {
  const prod = buildCsp({ dev: false, preview: false });
  assert.match(prod, /frame-ancestors 'none'/);
  assert.match(prod, /object-src 'none'/);
  assert.doesNotMatch(prod, /unsafe-eval|vercel\.live/);
  assert.match(buildCsp({ dev: false, preview: true }), /vercel\.live/);
  const keys = securityHeaders({ NODE_ENV: "production" }).map((h) => h.key);
  for (const k of ["Content-Security-Policy", "Strict-Transport-Security", "X-Content-Type-Options", "X-Frame-Options", "Referrer-Policy", "Permissions-Policy"]) assert.ok(keys.includes(k), k);
});
