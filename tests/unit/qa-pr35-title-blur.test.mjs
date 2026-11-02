// QA on PR #35: detail title saves on blur via a title-only action; checklist Add input uses the clean title focus style.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decideRename } from "../../src/lib/rename-blur.ts";
const read = (p) => readFileSync(new URL(`../../src/${p}`, import.meta.url), "utf8");
const detail = read("app/tasks/[id]/task-detail.tsx");

test("title commit decisions: changed, unchanged, empty, Enter-then-blur once", () => {
  assert.equal(decideRename(" Buy milk ", "Milk", null), "save");
  assert.equal(decideRename("Milk ", "Milk", null), "none");
  assert.equal(decideRename(" ", "Milk", null), "revert");
  let sent = null, saves = 0;
  for (const v of ["Buy milk", "Buy milk"]) if (decideRename(v, "Milk", sent) === "save") { sent = v; saves++; }
  assert.equal(saves, 1);
});
test("title saves on blur/Enter through renameTaskAction with only id + title; Escape reverts", () => {
  assert.match(detail, /onBlur=\{\(e\) => commitTitle\(e\.currentTarget\)\}/);
  assert.match(detail, /e\.key === "Enter" && !e\.shiftKey/);
  assert.match(detail, /e\.key === "Escape"[^\n]*value = task\.title/);
  assert.match(detail, /fd\.set\("id", task\.id\); fd\.set\("title", title\);/);
  assert.match(detail, /startRename\(\(\) => renameAction\(fd\)\)/);
  assert.match(detail, /reportSave\(renamed\)/);
  // select re-sync and 200-char counter untouched
  assert.match(detail, /syncSelects\(formRef\.current/);
  assert.match(detail, /nearLimit\(len, 200\)/);
});
test("renameTaskAction / renameTask update only the title", () => {
  const act = read("app/tasks/actions.ts");
  assert.match(act, /export async function renameTaskAction[\s\S]*renameTask\(s, form\.get\("id"\), form\.get\("title"\)\)/);
  const data = read("lib/data/tasks.ts");
  assert.match(data, /update tasks set title = \$3, updated_at = now\(\) where id = \$2 and family_id = \$1/);
});
test("checklist Add item input uses the clean title-in focus style", () => {
  assert.match(read("app/tasks/[id]/task-extras.tsx"), /aria-label="New checklist item" className="title-in( ci-add-in)?"/);
  const css = read("app/globals.css");
  assert.match(css, /\.title-in:focus, [^{]*\{ outline: none; box-shadow: inset 0 -1px 0 var\(--c, var\(--accent\)\); \}/);
  assert.match(css, /\.title-in:focus-visible/);
  assert.match(css, /\.title-in, [^{]*\{[^}]*caret-color: var\(--c, var\(--accent\)\)/);
});
