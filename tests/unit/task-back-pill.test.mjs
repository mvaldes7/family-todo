// Task detail back link: ghost pill with chevron, 44px tap target, same destination, no extra safe-area padding.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (p) => readFileSync(new URL(`../../src/${p}`, import.meta.url), "utf8");
const css = read("app/globals.css");
const page = read("app/tasks/[id]/page.tsx");

test("task detail back link is a pill to the same destination", () => {
  assert.match(page, /<nav className="back back-pill"><Link href=\{from\}><span className="back-chev" aria-hidden="true">‹<\/span>\{backLabel\}<\/Link><\/nav>/);
  assert.match(css, /\.back\.back-pill a \{[^}]*min-height: 44px;[^}]*border-radius: 22px;/);
  const pill = css.slice(css.indexOf(".back.back-pill {"), css.indexOf(".back-chev"));
  assert.doesNotMatch(pill, /safe-area/, ".shell already handles the top inset");
});
