// Add sheet: header Add is a filled accent pill (>=44px, looks off until trimmed title, still focusable); checklist Add is an outline button.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("../../src/app/add-task.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../../src/app/globals.css", import.meta.url), "utf8");

test("header Add is a filled pill that lights up once the trimmed title is non-empty (aria-disabled, not disabled, until then)", () => {
  assert.match(src, /<button type="submit" className="add-pill" disabled=\{pending\} aria-disabled=\{!hasText \|\| undefined\}>/);
  assert.match(css, /\.add-pill\[aria-disabled="true"\] \{ background: #ecebf3; color: #5d5a70; box-shadow: none;/);
  assert.match(src, /setHasText\(e\.currentTarget\.value\.trim\(\) !== ""\)/);
  assert.match(src, /setHasText\(false\); \}\}/, "reset dims it again");
  assert.match(css, /\.add-pill \{ min-height: 44px;[^}]*background: var\(--accent\); color: var\(--accent-fg\);/);
  assert.match(css, /\.add-pill:disabled \{ opacity: \.4;/);
});
test("checklist Add is an outline button (1px accent border, no fill); Enter still adds without submitting", () => {
  assert.match(src, /<button type="button" className="btn outline sm" onClick=\{addItem\}>Add<\/button>/);
  assert.match(css, /\.btn\.outline \{ background: transparent; color: var\(--accent-ink\); border: 1px solid var\(--accent\); box-shadow: none; \}/);
  assert.match(src, /if \(e\.key === "Enter" && !e\.nativeEvent\.isComposing\) \{ e\.preventDefault\(\); addItem\(\); \}/);
  assert.match(src, /itemRef\.current\?\.focus\(\);/);
  assert.match(css, /\.sheet \.sheet-hd \{ position: sticky; top: 0;/);
});
test("task detail checklist Add shares the same outline class (not a filled pill); tap target + Enter/focus unchanged", () => {
  const detail = readFileSync(new URL("../../src/app/tasks/[id]/task-extras.tsx", import.meta.url), "utf8");
  const add = detail.slice(detail.indexOf("function AddItemForm"));
  assert.match(add, /<button type="submit" className="btn outline sm">Add<\/button>/);
  assert.doesNotMatch(add, /className="btn primary sm">Add</);
  assert.match(add, /<form onSubmit=\{onSubmit\} className="ci add">/);
  assert.match(add, /enterKeyHint="done"/);
  assert.match(add, /e\.preventDefault\(\);\s*ref\.current\?\.focus\(\);/);
  assert.doesNotMatch(css, /\.btn\.outline[^{]*\{[^}]*(min-height|padding|height)/, "outline only restyles; size comes from .btn.sm");
});
