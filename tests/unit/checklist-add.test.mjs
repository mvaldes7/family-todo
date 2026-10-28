// TSK-028/029: checklist add field submits from Enter / iOS Go, has a visible Add button, keeps focus,
// queues rapid adds in order and keeps the typed text if a save fails.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cleanItemTitle } from "../../src/lib/checklist.ts";
import { canAddItem } from "../../src/lib/form-checks.ts";
import { ValidationError } from "../../src/lib/validate.ts";
const src = readFileSync(new URL("../../src/app/tasks/[id]/task-extras.tsx", import.meta.url), "utf8");
const add = src.slice(src.indexOf("function AddItemForm"));

test("add field is inside a form with onSubmit, Enter/Go hint and a visible Add button", () => {
  assert.match(add, /<form onSubmit=\{onSubmit\} className="ci add">/);
  assert.match(add, /enterKeyHint="done"/);
  assert.match(add, /<button type="submit"[^>]*>Add<\/button>/);
  assert.doesNotMatch(add, /<button type="submit"[^>]*(hidden|disabled)/, "Add stays usable while a save is in flight");
});
test("empty / whitespace-only text is not submitted", () => {
  assert.equal(canAddItem(""), false);
  assert.equal(canAddItem("   "), false);
  assert.equal(canAddItem(" Find solution "), true);
  assert.match(add, /if \(!canAddItem\(text\)\) return;/);
  assert.throws(() => cleanItemTitle("   "), ValidationError);
  assert.equal(cleanItemTitle(" Find  solution "), "Find solution");
});
test("field clears and keeps focus right away (no remount)", () => {
  assert.doesNotMatch(src, /key=\{`add-/);
  assert.match(add, /ref\.current\?\.focus\(\);/);
  assert.match(add, /setText\(""\);/);
});
test("rapid adds are chained in order, one save at a time, shown as Saving… rows", () => {
  assert.match(add, /chain\.current = chain\.current\.then\(\(\) => save\(item\)\);/);
  assert.match(add, /queue\.map\(/);
  assert.match(add, /Saving…/);
});
test("a failed save puts its text back (unless something new was typed) and shows the error", () => {
  assert.match(add, /setText\(\(cur\) => \(cur\.trim\(\) \? cur : item\.title\)\);/);
  assert.match(add, /setError\(`"\$\{item\.title\}" wasn't added: \$\{msg\}`\)/);
  assert.match(add, /catch \{\s*msg = "Couldn't save/);
});
test("existing item rows still render one form per item (multiple items)", () => {
  assert.match(src, /items\.map\(\(it, i\) => \(/);
});
