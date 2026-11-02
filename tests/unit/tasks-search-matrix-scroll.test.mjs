// My Tasks search (title + notes, client-side) and Matrix quadrants sorted by due date, scrolling in place.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { filterBySearch, matchesSearch, searchTerms } from "../../src/lib/task-search.ts";
import { byDueAsc } from "../../src/lib/matrix.ts";
const read = (p) => readFileSync(new URL(`../../src/${p}`, import.meta.url), "utf8");
const css = read("app/globals.css");

test("search: empty query matches all; title and notes; case/accent-insensitive; all words required", () => {
  const ts = [{ title: "Buy milk", notes: null }, { title: "Call plumber", notes: "Ask about the Café sink" }, { title: "Pay rent", notes: "" }];
  assert.equal(filterBySearch(ts, "   ").length, 3);
  assert.deepEqual(filterBySearch(ts, "MILK").map((t) => t.title), ["Buy milk"]);
  assert.deepEqual(filterBySearch(ts, "cafe").map((t) => t.title), ["Call plumber"]);
  assert.deepEqual(filterBySearch(ts, "plumber sink").map((t) => t.title), ["Call plumber"]);
  assert.equal(matchesSearch(ts[0], "milk sink"), false);
  assert.equal(matchesSearch({ title: "x" }, "x"), true);
  assert.deepEqual(searchTerms("  a  B "), ["a", "b"]);
});

test("My Tasks: search wraps the rows, below the person/range filters, and passes notes", () => {
  const page = read("app/my-tasks/page.tsx");
  assert.ok(page.indexOf('aria-label="Range"') < page.indexOf("<SearchScope>"));
  assert.match(page, /<SearchItem key=\{t\.id\} title=\{t\.title\} notes=\{t\.notes\}>/);
  assert.match(read("app/my-tasks/search.tsx"), /type="search"/);
  assert.match(css, /\.search-in \{[^}]*width: 100%; min-width: 0;[^}]*font-size: 16px;/);
});

test("matrix sort: due ascending, undated last, stable", () => {
  const d = (s) => new Date(s);
  const ts = [{ id: "a", dueAt: null }, { id: "b", dueAt: d("2026-11-05") }, { id: "c", dueAt: d("2026-11-02") }, { id: "e", dueAt: null }, { id: "f", dueAt: d("2026-11-02") }];
  assert.deepEqual(byDueAsc(ts).map((t) => t.id), ["c", "f", "b", "a", "e"]);
  assert.equal(ts[0].id, "a", "input not mutated");
  assert.match(read("app/matrix/page.tsx"), /byDueAsc\(q\[x\.key\]\)\.map\(/);
});

test("matrix CSS: quadrant list scrolls in place (~5 cards), contained, no Show more", () => {
  assert.match(css, /\.mx-list\.mx-scroll \{ max-height: 270px; overflow-y: auto; -webkit-overflow-scrolling: touch; overscroll-behavior: contain;/);
  assert.doesNotMatch(css, /\.mx-more/);
  assert.match(css, /\.mx \{ grid-auto-rows: 1fr;/);
  assert.match(read("app/matrix/page.tsx"), /<span className="mx-c">\{q\[x\.key\]\.length\}<\/span>/);
});
