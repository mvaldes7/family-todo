// TSK-028: checklist add field submits from Enter / iOS Go, has a visible Add button, and keeps focus for quick entry.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cleanItemTitle } from "../../src/lib/checklist.ts";
import { ValidationError } from "../../src/lib/validate.ts";
const src = readFileSync(new URL("../../src/app/tasks/[id]/task-extras.tsx", import.meta.url), "utf8");
const add = src.slice(src.indexOf("function AddItemForm"));

test("add field is inside a form with an action and onSubmit", () => {
  assert.match(add, /<form action=\{action\} className="ci add"\s+onSubmit=/);
  assert.match(add, /name="op" value="add-item"/);
});
test("Enter/Go hint and a visible submit button", () => {
  assert.match(add, /enterKeyHint="done"/);
  assert.match(add, /<button type="submit"[^>]*>Add<\/button>/);
  assert.doesNotMatch(add, /<button type="submit"[^>]*hidden/);
});
test("empty / whitespace-only text is not submitted", () => {
  assert.match(add, /if \(!canAddItem\(ref\.current\?\.value \?\? ""\)\) \{ e\.preventDefault\(\)/);
  const body = src.match(/export function canAddItem\(raw: string\): boolean \{\s*return (.*);/)[1];
  assert.equal(body, "raw.trim().length > 0");
  assert.throws(() => cleanItemTitle("   "), ValidationError);
  assert.equal(cleanItemTitle(" Find  solution "), "Find solution");
});
test("form is not remounted per add (keeps focus); field is cleared and refocused", () => {
  assert.doesNotMatch(src, /key=\{`add-/);
  assert.match(add, /ref\.current\.value = "";\s*ref\.current\.focus\(\);/);
  assert.match(add, /\}, \[ok\]\);/);
});
test("existing item rows still render one form per item (multiple items)", () => {
  assert.match(src, /items\.map\(\(it, i\) => \(/);
});
