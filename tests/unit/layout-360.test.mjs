// 360px QA guards (verified visually with headless Chrome at 360/390; these lock the rules in).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const css = readFileSync(new URL("../../src/app/globals.css", import.meta.url), "utf8");
const sheet = readFileSync(new URL("../../src/app/add-task.tsx", import.meta.url), "utf8");

test("bottom padding clears nav height + safe area; anchored scrolling avoids the nav", () => {
  assert.match(css, /--nav-h:\s*56px/);
  assert.match(css, /\.shell \{[^}]*padding:[^;]*calc\(var\(--nav-h\) \+ \d+px \+ env\(safe-area-inset-bottom\)\)/);
  assert.match(css, /scroll-padding-bottom: calc\(var\(--nav-h\) \+ env\(safe-area-inset-bottom\)/);
  assert.match(css, /\.tabbar a \{ white-space: nowrap; \}/, "tab labels never wrap (nav height stays --nav-h)");
});

test("Who options: legend outside the segmented control, options wrap with a gap", () => {
  assert.match(sheet, /<legend>Who<\/legend>\s*<div className="seg-opts">/);
  assert.match(css, /\.seg-opts \{[^}]*flex-wrap: wrap;[^}]*gap: 4px/);
  assert.match(css, /\.seg-in legend \{ float: none;/);
});

test("Due date and Time inputs fill equal columns", () => {
  assert.match(css, /\.row2 input\[type=date\], \.row2 input\[type=time\] \{[^}]*width: 100%; min-width: 0;/);
});
