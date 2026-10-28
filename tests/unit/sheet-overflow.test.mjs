// TSK-025: bottom sheets fit short viewports — header pinned, body scrolls (verified with Playwright at 1280x670, 390x844, 375x667).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const css = readFileSync(new URL("../../src/app/globals.css", import.meta.url), "utf8");
const addTask = readFileSync(new URL("../../src/app/add-task.tsx", import.meta.url), "utf8");

test("sheet is capped to the viewport with a vh fallback before dvh", () => {
  assert.match(css, /\.sheet \{[^}]*max-height: calc\(100vh[^;]*;\s*max-height: calc\(100dvh - env\(safe-area-inset-top\)/);
  assert.match(css, /\.sheet \{[^}]*overflow: hidden/);
});
test("open sheet is a flex column; form fills it and can shrink", () => {
  assert.match(css, /\.sheet\[open\] \{ display: flex; flex-direction: column; \}/);
  assert.match(css, /\.sheet > form \{[^}]*flex-direction: column;[^}]*min-height: 0/);
  assert.match(css, /\.sheet \.sheet-hd \{ flex: none;/);
});
test("sheet body scrolls internally and clears the bottom safe area", () => {
  assert.match(css, /\.sheet-body \{[^}]*min-height: 0; overflow-y: auto; overscroll-behavior: contain;[^}]*env\(safe-area-inset-bottom\)/);
});
test("add-task: header outside the scrolling body", () => {
  assert.match(addTask, /<\/div>\s*<div className="sheet-body"[^>]*>\s*<input name="title"/);
});
