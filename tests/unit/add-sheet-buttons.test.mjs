// Add sheet: header Add is a filled accent pill (>=44px, disabled until trimmed title); checklist Add is an outline button.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("../../src/app/add-task.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../../src/app/globals.css", import.meta.url), "utf8");

test("header Add is a filled pill, disabled until the trimmed title is non-empty", () => {
  assert.match(src, /<button type="submit" className="add-pill" disabled=\{pending \|\| !hasText\}>/);
  assert.match(src, /setHasText\(e\.currentTarget\.value\.trim\(\) !== ""\)/);
  assert.match(src, /setHasText\(false\); \}\}/, "reset dims it again");
  assert.match(css, /\.add-pill \{ min-height: 44px;[^}]*background: var\(--accent\); color: #fff;/);
  assert.match(css, /\.add-pill:disabled \{ opacity: \.4;/);
});
test("checklist Add is an outline button (1px accent border, no fill); Enter still adds without submitting", () => {
  assert.match(src, /<button type="button" className="btn outline sm" onClick=\{addItem\}>Add<\/button>/);
  assert.match(css, /\.btn\.outline \{ background: transparent; color: var\(--accent\); border: 1px solid var\(--accent\); box-shadow: none; \}/);
  assert.match(src, /if \(e\.key === "Enter" && !e\.nativeEvent\.isComposing\) \{ e\.preventDefault\(\); addItem\(\); \}/);
  assert.match(src, /itemRef\.current\?\.focus\(\);/);
  assert.match(css, /\.sheet \.sheet-hd \{ position: sticky; top: 0;/);
});
