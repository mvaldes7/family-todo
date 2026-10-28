// QA PR30 lows: matrix chip clears the avatar, due-today not red, add sheet fits 360x740 with keyboard handling.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { shortDay } from "../../src/lib/my-tasks.ts";
const read = (p) => readFileSync(new URL(`../../src/${p}`, import.meta.url), "utf8");
const css = read("app/globals.css");

test("matrix header reserves the avatar box (14px inset + 44px) on the right", () => {
  const m = css.match(/\.mxh \{[^}]*padding-right: (\d+)px/);
  assert.ok(m && Number(m[1]) >= 58, "mxh padding-right must clear .me-link");
  assert.doesNotMatch(css, /\.mxh \{[^}]*padding-right: 20px/);
});
test("due today is never urgent unless actually past", () => {
  const tz = "America/Los_Angeles"; const now = new Date("2026-10-27T17:00:00Z");
  assert.equal(shortDay(new Date("2026-10-28T06:59:00Z"), now, tz, true).urgent, false);
  assert.equal(shortDay(new Date("2026-10-28T03:00:00Z"), now, tz, true).urgent, false);
  assert.equal(shortDay(new Date("2026-10-27T15:00:00Z"), now, tz, true).urgent, true);
  assert.equal(shortDay(new Date("2026-10-26T15:00:00Z"), now, tz, true).urgent, true);
});
test("add sheet: body children don't shrink, header sticky, keyboard-aware", () => {
  assert.match(css, /\.sheet-body > \* \{ flex-shrink: 0; \}/);
  assert.match(css, /\.sheet \.sheet-hd \{ position: sticky; top: 0;/);
  assert.match(read("app/layout.tsx"), /interactiveWidget: "resizes-content"/);
  assert.match(read("app/add-task.tsx"), /className="sheet-body" onFocus=/);
});
