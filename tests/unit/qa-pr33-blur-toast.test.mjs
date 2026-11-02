// QA on PR #33: checklist rename saves on blur (once), and the save toast sits bottom-center above the keyboard.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decideRename } from "../../src/lib/rename-blur.ts";
import { keyboardLift } from "../../src/lib/save-toast.ts";
const read = (p) => readFileSync(new URL(`../../src/${p}`, import.meta.url), "utf8");

test("blur: changed text saves, trimmed", () => {
  assert.equal(decideRename("  Milk 2% ", "Milk", null), "save");
});
test("blur: unchanged (or whitespace-only change) does nothing", () => {
  assert.equal(decideRename("Milk", "Milk", null), "none");
  assert.equal(decideRename("  Milk  ", "Milk", null), "none");
});
test("blur: empty reverts", () => {
  assert.equal(decideRename("   ", "Milk", null), "revert");
  assert.equal(decideRename("", "Milk", "Eggs"), "revert");
});
test("Enter then blur saves once", () => {
  let lastSent = null, saves = 0;
  const commit = (v) => { if (decideRename(v, "Milk", lastSent) === "save") { lastSent = v.trim(); saves++; } };
  commit("Oat milk"); // Enter
  commit("Oat milk"); // blur caused by the round-trip / tap away
  assert.equal(saves, 1);
  commit("Oat milk 2"); // a further edit still saves
  assert.equal(saves, 2);
});
test("checklist title submits via the rename-item submitter on Enter and blur; Escape reverts", () => {
  const src = read("app/tasks/[id]/task-extras.tsx");
  assert.match(src, /requestSubmit\(btn \?\? undefined\)/);
  assert.match(src, /button\[value="rename-item"\]/);
  assert.match(src, /onBlur=\{\(e\) => commit\(e\.currentTarget\)\}/);
  assert.match(src, /e\.key === "Escape"[\s\S]{0,300}value = title/);
});
test("keyboard lift follows the visual viewport bottom", () => {
  assert.equal(keyboardLift(740, 740, 0), 0);
  assert.equal(keyboardLift(740, 440, 0), 300);
  assert.equal(keyboardLift(740, 440, 120), 180);
  assert.equal(keyboardLift(740, 800, 0), 0);
  assert.match(read("app/save-toast.tsx"), /translateY\(\$\{-lift\}px\)/);
});
test("detail page has no floating + button for the toast to collide with", () => {
  assert.doesNotMatch(read("app/tasks/[id]/page.tsx"), /AddTask|className="fab"/);
});
