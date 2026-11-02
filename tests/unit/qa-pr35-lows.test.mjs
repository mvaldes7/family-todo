// QA lows on PR #35: toast clear of nav/content, checklist Escape reverts without saving, clean Notes focus.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decideRename } from "../../src/lib/rename-blur.ts";
import { keyboardLift } from "../../src/lib/save-toast.ts";
const read = (p) => readFileSync(new URL(`../../src/${p}`, import.meta.url), "utf8");
const css = read("app/globals.css");
const extras = read("app/tasks/[id]/task-extras.tsx");

test("toast sits above the bottom nav on every width and the detail page reserves room for it", () => {
  assert.match(css, /\.toast-wrap \{[^}]*bottom: calc\(var\(--toast-nav, 0px\) \+ max\(env\(safe-area-inset-bottom\), 0px\) \+ var\(--toast-gap\)\)/);
  assert.match(css, /body:has\(\.tabbar\) \{ --toast-nav: var\(--nav-h\); \}/);
  assert.match(css, /\.shell:has\(\.task-page\) \{ padding-bottom: calc\(var\(--toast-nav\) \+ var\(--toast-h\) \+ var\(--toast-gap\) \* 2/);
  // no media query limits the nav offset to mobile
  assert.doesNotMatch(css, /@media[^{]*\{[^}]*--toast-nav/);
  // iOS keyboard lift is still applied by the component
  assert.match(read("app/save-toast.tsx"), /translateY\(\$\{-lift\}px\)/);
  assert.equal(keyboardLift(800, 500, 0), 300);
});

test("checklist Escape: marks cancelled before blur, restores saved text, blur after it doesn't save", () => {
  const fn = extras.slice(extras.indexOf("function ChecklistTitle"));
  assert.match(fn, /if \(cancelled\.current\) return;/);
  assert.match(fn, /onFocus=\{\(\) => \{ cancelled\.current = false; \}\}/);
  const esc = fn.slice(fn.indexOf('e.key === "Escape"'));
  const iVal = esc.indexOf("el.value = title"), iCancel = esc.indexOf("cancelled.current = true"), iBlur = esc.indexOf("el.blur()");
  assert.ok(iVal > 0 && iCancel > iVal && iBlur > iCancel, "revert, then cancel flag, then blur");
  // simulate: edit, Escape, synchronous blur -> no save
  let cancelled = false, saves = 0; const el = { value: "Milk" };
  const commit = () => { if (cancelled) return; if (decideRename(el.value, "Milk", null) === "save") saves++; };
  el.value = "Oat milk"; el.value = "Milk"; cancelled = true; commit();
  assert.equal(saves, 0); assert.equal(el.value, "Milk");
  cancelled = false; el.value = "Oat milk"; commit(); assert.equal(saves, 1);
});

test("Notes fields (detail + add sheet) use the clean focus: no outline/box, colored hairline, caret", () => {
  assert.match(css, /\.notes, \.stack textarea\.fld-notes \{[^}]*outline: none; box-shadow: none; caret-color: var\(--c, var\(--accent\)\)/);
  assert.match(css, /\.notes:focus, \.notes:focus-visible \{ outline: none; box-shadow: none; border-bottom-color: var\(--c, var\(--accent\)\); \}/);
  assert.match(css, /\.stack textarea\.fld-notes:focus, \.stack textarea\.fld-notes:focus-visible \{[^}]*border-color: var\(--c, var\(--accent\)\)/);
});
