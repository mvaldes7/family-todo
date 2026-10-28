// Direction A (accent bars): owner bars, Today header, matrix cleanup, FAB clearance.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { visibleTiles } from "../../src/lib/matrix.ts";
const read = (p) => readFileSync(new URL(`../../src/${p}`, import.meta.url), "utf8");
const css = read("app/globals.css");

test("task rows carry an owner bar: --c = owner color, Together = split, faded when done", () => {
  const row = read("app/task-row.tsx");
  assert.match(row, /\["t", "own", ring \? null : "own-b", done \? "isdone" : null\]/);
  assert.match(row, /"--c": ring/);
  assert.match(css, /\.t\.own::before \{[^}]*width: 3px;[^}]*background: var\(--c\)/);
  assert.match(css, /\.own-b \{ --c: linear-gradient\(var\(--mike\) 50%, var\(--emma\) 50%\); \}/);
  assert.match(css, /\.t\.isdone::before \{ opacity: \.3; \}/);
});

test("Today header: uppercase date, big title, stats from headerStats, ring, accent bar, progressbar", () => {
  const page = read("app/page.tsx");
  assert.match(page, /const h = headerStats\(v\)/);
  assert.match(page, /\{h\.done\}\/\{h\.total\}/);
  assert.match(page, /role="progressbar"[^>]*aria-valuenow=\{h\.done\}/);
  assert.match(page, /className="sr-only">\{countsLine\(v\)\}/, "counts sentence stays available to screen readers");
  assert.match(css, /\.hx \.date \{[^}]*text-transform: uppercase/);
  assert.match(css, /\.hx h1 \{ font-size: 36px;/);
  assert.match(css, /\.hx \{[^}]*border-left: 4px solid var\(--me/);
  assert.match(css, /\.hx-ring \{[^}]*conic-gradient\(var\(--me, var\(--accent\)\) var\(--p/);
  assert.match(css, /\.pseg\.done \{ background: var\(--me[^}]*\} \.pseg\.over \{ background: #e5484d; \}/);
});

test("matrix: at most 2 tiles until expanded; hidden count for the toggle", () => {
  const five = [1, 2, 3, 4, 5];
  assert.deepEqual(visibleTiles(five, 2, false), { shown: [1, 2], hidden: 3 });
  assert.deepEqual(visibleTiles(five, 2, true), { shown: five, hidden: 3 });
  assert.deepEqual(visibleTiles([1, 2], 2, false), { shown: [1, 2], hidden: 0 });
  assert.deepEqual(visibleTiles([], 2, false), { shown: [], hidden: 0 });
  const list = read("app/matrix/quadrant-list.tsx");
  assert.match(list, /aria-expanded=\{open\}/);
  assert.match(list, /`Show \$\{hidden\} more`/);
});

test("matrix CSS: equal rows, no colored top borders, 2-line clamp, chip, FAB room", () => {
  assert.match(css, /\.mx \{ grid-auto-rows: 1fr;[^}]*padding-bottom: calc\(60px \+ 40px\)/);
  assert.match(css, /\.mx-q \{ display: flex; flex-direction: column; border-top: 0;/);
  assert.match(css, /\.mx-t \{[^}]*-webkit-line-clamp: 2;/);
  assert.match(css, /\.who \{[^}]*border-radius: 20px;/);
  assert.match(read("app/matrix/page.tsx"), /<PersonChip people=\{members\} who=\{who\} \/>/);
});

test("pages with the floating + get bottom room for it (Today, My Tasks, lists, matrix)", () => {
  assert.match(css, /\.shell:has\(\.fab\) \{ padding-bottom: calc\(96px \+ 60px \+ 16px \+ env\(safe-area-inset-bottom\)\); \}/);
});

test("detail + add sheet: owner title bar, tinted cards, selected-person bar, colored title underline", () => {
  assert.match(read("app/tasks/[id]/page.tsx"), /className=\{owner \? "task-page own" : "task-page own own-b"\}/);
  assert.match(read("app/tasks/[id]/task-detail.tsx"), /className=\{shown \? "detail own" : "detail own own-b"\}/);
  assert.match(css, /\.task-page \.detail-title::before \{[^}]*background: var\(--c\)/);
  const add = read("app/add-task.tsx");
  assert.match(add, /onChange=\{\(\) => setWho\(m\.id\)\}/);
  assert.match(add, /setWho\(me\)/, "reset restores the default person");
  assert.match(css, /\.stack\.own \.seg-in input:checked \+ span \{ box-shadow: inset 3px 0 0 var\(--c\)/);
  assert.match(css, /\.stack\.own \.title-in \{ border-bottom: 2px solid var\(--c\) !important;/);
});
