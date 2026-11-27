// Task detail uses the add sheet's header layout (back | "Edit task" | Save) in a sticky bar that owns the top
// safe-area inset, so the back pill, Save and avatar never sit under the iPhone clock/battery. Works alongside
// #53's fixed .safe-top bar.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (p) => readFileSync(new URL(`../../src/${p}`, import.meta.url), "utf8");
const css = read("app/globals.css");
const detail = read("app/tasks/[id]/task-detail.tsx");
const rule = (sel) => { const i = css.indexOf(sel + " {"); assert.ok(i >= 0, `missing ${sel}`); return css.slice(i, css.indexOf("}", i) + 1); };

test("header holds the back pill, a centered title and the autosave status (no Save button)", () => {
  assert.match(detail, /<header className="task-hd">\s*\{back\}\s*<b className="task-hd-t">Edit task<\/b>/);
  assert.match(detail, /<span className="task-hd-act">\s*<span className=\{retryable \? "as-status sr-only" : "as-status"\} role="status" aria-live="polite">\{label\}<\/span>/);
  assert.match(detail, /retryable \? <button type="button" className="as-retry" onClick=\{\(\) => void auto\.current\?\.retry\(\)\}>Retry<\/button>/);
  assert.match(detail, /<form id="task-form"/);
  assert.doesNotMatch(detail, /form="task-form"/, "nothing submits the task form any more");
  assert.doesNotMatch(detail, />Save</);
  const st = rule(".as-retry");
  assert.match(st, /min-height: 44px;/);
  assert.match(st, /font-size: 16px;/);
});

test("sticky header pads itself by the top inset; shell inset not doubled; avatar hidden on this page", () => {
  const hd = rule(".task-hd");
  assert.match(hd, /position: sticky; top: 0; z-index: 16;/);
  assert.match(hd, /padding: calc\(env\(safe-area-inset-top, 0px\) \+ 6px\) 16px 10px; background: var\(--bg\);/);
  assert.match(hd, /grid-template-columns: minmax\(0, 1fr\) auto minmax\(0, 1fr\)/);
  assert.match(css, /\.shell:has\(\.task-page\) \{ padding-top: 0; \}/);
  assert.match(css, /\.shell:has\(\.task-page\) \.me-link \{ display: none; \}/);
  const safeTop = rule(".safe-top");
  assert.match(safeTop, /z-index: 15;/, "header sits just above #53's bar, same --bg fill");
});

test("long back labels truncate instead of pushing Save off screen at 360px", () => {
  assert.match(css, /\.back-l \{ min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; \}/);
  assert.match(css, /\.task-hd \.back\.back-pill a \{ max-width: 100%; \}/);
});
