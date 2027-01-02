import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { swipeDirection } from "../../src/lib/task-swipe.ts";

const read = (path) => readFileSync(new URL(`../../src/${path}`, import.meta.url), "utf8");

test("swipe direction requires a deliberate horizontal gesture", () => {
  assert.equal(swipeDirection({ x: 160, y: 10 }, { x: 100, y: 18 }), "left");
  assert.equal(swipeDirection({ x: 20, y: 10 }, { x: 82, y: 12 }), "right");
  assert.equal(swipeDirection({ x: 120, y: 10 }, { x: 80, y: 12 }), null, "short movement is not a swipe");
  assert.equal(swipeDirection({ x: 120, y: 10 }, { x: 60, y: 90 }), null, "vertical scrolling is not a swipe");
});

test("task rows expose Delete through swipe and call the existing delete action on activation", () => {
  const row = read("app/task-row.tsx");
  const css = read("app/globals.css");
  assert.match(row, /onTouchStart=\{touchStartRow\}/);
  assert.match(row, /onTouchEnd=\{touchEndRow\}/);
  assert.match(row, /if \(direction === "left"\) openRow\(\);/);
  assert.match(row, /DELETE_REQUESTED_EVENT, \{ detail: \{ id, from \} \}/);
  assert.match(read("app/delete-focus.tsx"), /commitDeleteAction\(p\.id\)/);
  assert.match(read("app/tasks/actions.ts"), /export async function commitDeleteAction[\s\S]*?deleteTask\(s, id\)/);
  const deleteButton = row.slice(row.indexOf('className="task-swipe-action task-delete"'), row.indexOf("</button>"));
  assert.match(deleteButton, /onClick=\{remove\}/);
  assert.match(deleteButton, /aria-label=\{`Delete "\$\{title\}"`\}/);
  assert.match(row, /rowClass\(ring, optimisticDone\).*task-swipe-row/);
  assert.match(row, /className=\{optimisticDone \? "ck done" : "ck"\}/);
  assert.match(row, /<Link className="tx" href=/);
  assert.match(row, /event\.key === "ArrowLeft"/);
  assert.match(row, /event\.key === "Escape"/);
  assert.match(row, /role="alert"/);
  assert.match(css, /\.task-swipe-action \{[^}]*width: 76px;[^}]*min-height: 44px;/);
  assert.match(css, /\.task-swipe \{[^}]*touch-action: pan-y;/);
  assert.match(css, /\.task-swipe \{[^}]*border-top: 1px solid var\(--divider\);/);
  assert.match(css, /\.gh \+ \.task-swipe \{ border-top-color: #f0eff5; \}/);
  assert.match(css, /prefers-reduced-motion: reduce/);
});
