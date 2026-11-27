// Direction A (accent bars): owner bars, Today header, matrix cleanup, FAB clearance.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
  assert.match(css, /\.pseg\.done \{ background: var\(--me[^}]*\} \.pseg\.over \{ background: #e5484d; \}/);
});

test("matrix: Show more is gone; every tile renders in a scrolling list", () => {
  const list = read("app/matrix/quadrant-list.tsx");
  assert.doesNotMatch(list, /Show \$\{hidden\} more|aria-expanded/);
  assert.match(list, /tiles\.map\(/);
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

test("detail + add sheet: owner-tinted title field, tinted cards, selected-person bar", () => {
  assert.match(read("app/tasks/[id]/page.tsx"), /className=\{owner \? "task-page own" : "task-page own own-b"\}/);
  assert.match(read("app/tasks/[id]/task-detail.tsx"), /className=\{shown \? "detail own" : "detail own own-b"\}/);
  // The owner color moved from a 4px bar beside the title into the title field's tint (see title-inputs.test.mjs).
  assert.doesNotMatch(css, /\.task-page \.detail-title::before/);
  assert.match(css, /\.title-field \{ --tc: var\(--c, var\(--accent\)\);/);
  const add = read("app/add-task.tsx");
  assert.match(add, /onChange=\{\(\) => setWho\(m\.id\)\}/);
  assert.match(add, /setWho\(me\)/, "reset restores the default person");
  assert.match(css, /\.stack\.own \.seg-in input:checked \+ span \{ box-shadow: inset 3px 0 0 var\(--c\)/);
  assert.match(css, /\.stack\.own \.title-in \{ caret-color: var\(--c\); \}/);
});
