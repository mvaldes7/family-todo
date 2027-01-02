import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { focusAfterDelete } from "../../src/lib/task-swipe.ts";

const read = (path) => readFileSync(new URL("../../src/" + path, import.meta.url), "utf8");
const row = () => read("app/task-row.tsx");

test("L1: focus after delete goes to the next row, the previous row when last, or Add task when none remain", () => {
  const ids = ["a", "b", "c"];
  assert.deepEqual(focusAfterDelete(ids, 0), { kind: "row", id: "b", deleted: "a" });
  assert.deepEqual(focusAfterDelete(ids, 1), { kind: "row", id: "c", deleted: "b" });
  assert.deepEqual(focusAfterDelete(ids, 2), { kind: "row", id: "b", deleted: "c" }, "last row falls back to the previous row");
  assert.deepEqual(focusAfterDelete(["only"], 0), { kind: "add", deleted: "only" }, "no rows remain");
  assert.equal(focusAfterDelete(ids, 3), null);
  assert.equal(focusAfterDelete(ids, -1), null);
});

test("L1: the row records the focus target before deleting, and the layout restores focus and announces politely", () => {
  const src = row();
  assert.match(src, /rememberFocusAfterDelete\(event\.currentTarget\.closest<HTMLElement>\("\.task-swipe"\)\)/);
  assert.match(src, /sessionStorage\.setItem\(DELETE_FOCUS_KEY/);
  assert.match(src, /data-task-id=\{id\}/);
  assert.match(src, /window\.dispatchEvent\(new Event\(DELETE_REQUESTED_EVENT\)\)/);
  const restore = read("app/delete-focus.tsx");
  assert.match(restore, /aria-live="polite"/);
  assert.match(restore, /TASK_DELETED_MESSAGE/);
  assert.match(restore, /\.fab\[aria-label="Add task"\]/);
  assert.match(restore, /querySelector<HTMLElement>\("a\.tx"\)/);
  assert.match(read("lib/task-swipe.ts"), /TASK_DELETED_MESSAGE = "Task deleted"/);
  assert.match(read("app/layout.tsx"), /<DeleteFocus \/>/);
});

test("L2: Escape on the focused Delete closes the row and returns focus to the row's title link", () => {
  const src = row();
  const esc = src.slice(src.indexOf('event.key === "Escape"'), src.indexOf("const remove"));
  assert.match(esc, /setSwipeOpen\(false\)/);
  assert.match(esc, /classList\.contains\("task-delete"\)/);
  assert.match(esc, /querySelector<HTMLElement>\("a\.tx"\)\?\.focus\(\)/);
  assert.doesNotMatch(esc, /\.blur\(\)/);
});

test("only one row is open at a time: opening a row tells the other rows to close", () => {
  const src = row();
  assert.match(src, /const openRow = \(\) => \{\s*setSwipeOpen\(true\);\s*window\.dispatchEvent\(new CustomEvent\(SWIPE_OPEN_EVENT, \{ detail: id \}\)\);/);
  assert.match(src, /if \(\(event as CustomEvent<string>\)\.detail !== id\) setSwipeOpen\(false\)/);
  assert.match(src, /window\.addEventListener\(SWIPE_OPEN_EVENT, onOtherOpen\)/);
  assert.match(src, /if \(direction === "left"\) openRow\(\);/);
  assert.match(src, /event\.key === "ArrowLeft" && !swipeOpen\) \{\s*event\.preventDefault\(\);\s*openRow\(\);/);
  assert.match(src, /onFocus=\{openRow\}/);
});

test("tapping an open row closes it instead of opening its details", () => {
  const src = row();
  const capture = src.slice(src.indexOf("onClickCapture"), src.indexOf("onKeyDown={keyDownRow}"));
  assert.match(capture, /if \(suppressClick\.current\) \{[\s\S]*return;\s*\}/, "the click that ends a swipe is still swallowed first");
  assert.match(capture, /if \(swipeOpen && event\.target instanceof Element && !event\.target\.closest\("\.task-swipe-action, \.task-hover-delete"\)\)/);
  assert.match(capture, /event\.preventDefault\(\);\s*event\.stopPropagation\(\);\s*setSwipeOpen\(false\);/);
});

test("desktop delete icon: pointer-only, 44px, named, SVG, same delete as the swipe button", () => {
  const src = row();
  const at = src.indexOf('className="task-hover-delete"');
  const hoverBtn = src.slice(at, src.indexOf("</button>", at));
  assert.match(hoverBtn, /aria-label=\{.Delete "\$\{title\}".\}/);
  assert.match(hoverBtn, /onClick=\{remove\}/);
  assert.match(hoverBtn, /disabled=\{deleting\}/);
  assert.match(hoverBtn, /<svg /);
  assert.match(hoverBtn, /aria-hidden="true"/);
  const css = read("app/globals.css");
  assert.match(css, /\.task-hover-delete \{ display: none; \}/, "hidden unless the pointer is fine and can hover");
  const media = css.slice(css.indexOf("@media (hover: hover) and (pointer: fine)"));
  assert.match(media, /\.task-hover-delete \{[^}]*width: 44px; height: 44px;/);
  assert.match(media, /\.task-swipe:hover \.task-hover-delete, \.task-hover-delete:focus-visible \{ opacity: 1; pointer-events: auto; \}/);
  assert.match(media, /\.task-hover-delete:focus-visible \{ outline: 2px solid var\(--accent\)/);
  assert.doesNotMatch(src, /\p{Extended_Pictographic}/u, "no emojis in the new row UI");
});

test("reduced motion: the row slide and the hover icon fade are covered by the global reduced-motion rule", () => {
  const css = read("app/globals.css");
  const start = css.indexOf("@media (prefers-reduced-motion: reduce) {\n  *, *::before, *::after");
  assert.ok(start > 0);
  assert.match(css.slice(start, start + 300), /transition-duration: 0\.01ms !important;/);
  assert.match(css, /\.task-swipe-row \{[^}]*transition: transform/);
});
