// iOS PWA status bar: viewport-fit=cover lets the page paint under a transparent
// status bar; .shell's padding-top offsets content at rest, but that padding
// scrolls away. A shared .safe-top bar in the root layout stays put.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (p) => readFileSync(new URL(`../../src/${p}`, import.meta.url), "utf8");
const css = read("app/globals.css");
const layout = read("app/layout.tsx");

test("installed PWA uses viewport-fit=cover and a default (dark-text) status bar", () => {
  assert.match(layout, /appleWebApp: \{[^}]*statusBarStyle: "default"/);
  assert.match(layout, /viewportFit: "cover"/);
});

test("root layout mounts a shared safe-top bar on every screen", () => {
  assert.match(layout, /<main className="shell"><div className="safe-top" aria-hidden="true" \/>/);
});

test("safe-top is a fixed solid bar using the top safe-area inset", () => {
  const start = css.indexOf(".safe-top {");
  assert.ok(start >= 0, "expected a .safe-top rule");
  const end = css.indexOf("}", start);
  const rule = css.slice(start, end + 1);
  assert.match(rule, /position: fixed;/);
  assert.match(rule, /top: 0;/);
  assert.match(rule, /padding-top: env\(safe-area-inset-top, 0px\);/);
  assert.match(rule, /background: var\(--bg\);/);
  assert.match(rule, /pointer-events: none;/);
  assert.match(rule, /z-index: 15;/);
});

test("shell still offsets content by the top inset at rest", () => {
  assert.match(css, /\.shell \{[^}]*padding: env\(safe-area-inset-top\) 0/);
});
