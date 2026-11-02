// Checklist 'Add item' focus is one 1px underline everywhere; the save toast is a plain dark pill.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (p) => readFileSync(new URL(`../../src/${p}`, import.meta.url), "utf8");
const css = read("app/globals.css");

test("both checklist Add inputs use the shared ci-add-in class", () => {
  assert.match(read("app/tasks/[id]/task-extras.tsx"), /aria-label="New checklist item" className="title-in ci-add-in"/);
  assert.match(read("app/add-task.tsx"), /aria-label="New checklist item" className="ci-add-in"/);
});

test("ci-add-in resets WebKit appearance, outline, box and tap highlight", () => {
  const base = css.match(/\.ci input\.ci-add-in \{([^}]*)\}/)[1];
  for (const d of ["-webkit-tap-highlight-color: transparent", "-webkit-appearance: none", "appearance: none", "outline: none", "box-shadow: none", "border: 0", "border-bottom: 1px solid transparent", "border-radius: 0 !important"])
    assert.ok(base.includes(d), d);
});

test("ci-add-in focus is only a 1px bottom border in the person's color", () => {
  assert.match(css, /\.ci input\.ci-add-in:focus, \.ci input\.ci-add-in:focus-visible \{ outline: none; box-shadow: none; border-bottom-color: var\(--c, var\(--accent\)\); \}/);
  assert.match(css, /\.own-b \.ci input\.ci-add-in:focus, \.own-b \.ci input\.ci-add-in:focus-visible \{ border-bottom-color: var\(--accent\); \}/);
});

test("save toast has no owner-colored left tab", () => {
  assert.doesNotMatch(css, /\.toast[^{]*\{[^}]*border-left: \d+px/);
  assert.doesNotMatch(css, /border-left-color: #e5484d/);
  assert.match(css, /\.toast, \.toast\.error \{ border-left: 0; \}/);
  assert.match(css, /\.toast \{[^}]*background: var\(--ink\)/);
});
