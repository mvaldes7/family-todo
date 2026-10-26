import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const btn = readFileSync(new URL("../../src/app/family/sign-out-button.tsx", import.meta.url), "utf8");
const page = readFileSync(new URL("../../src/app/family/page.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../../src/app/globals.css", import.meta.url), "utf8");

test("Family page: Sign out uses Better Auth, then goes to /sign-in, no confirm", () => {
  assert.match(btn, /^"use client";/);
  assert.match(btn, /authClient\.signOut\(\)/);
  assert.match(btn, /window\.location\.replace\("\/sign-in"\)/);
  assert.ok(btn.indexOf("signOut()") < btn.indexOf('replace("/sign-in")'), "redirect only after sign-out resolves");
  assert.doesNotMatch(btn, /confirm\(/);
  assert.match(btn, /type="button"/);
  assert.match(page, /<SignOutButton \/>/);
});

test("Sign out is a secondary action with a >=44px tap target", () => {
  assert.match(btn, /className="btn secondary signout"/);
  assert.match(css, /\.btn\.secondary \{[^}]*background: #ecebf3/);
  const h = Number(css.match(/\.btn\.signout \{[^}]*min-height: (\d+)px/)?.[1]);
  assert.ok(h >= 44, `min-height ${h}`);
});
