import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeCursor, parseCursor } from "../../src/lib/keyset-cursor.ts";
import { shortDay } from "../../src/lib/my-tasks.ts";

const page = readFileSync(new URL("../../src/app/lists/[id]/page.tsx", import.meta.url), "utf8");
const section = readFileSync(new URL("../../src/app/lists/[id]/done-section.tsx", import.meta.url), "utf8");
const tasks = readFileSync(new URL("../../src/lib/data/tasks.ts", import.meta.url), "utf8");
const css = readFileSync(new URL("../../src/app/globals.css", import.meta.url), "utf8");
const actions = readFileSync(new URL("../../src/app/lists/actions.ts", import.meta.url), "utf8");

test("list page loads older done history and keeps the 24h active query", () => {
  assert.match(page, /getListDoneHistory/);
  assert.match(page, /getTasks\(scope, \{ listId: list\.id \}\)/);
  assert.match(page, /ListDoneSection/);
  assert.match(page, /\{data\.list\.open\} left · \{data\.list\.done\} done/);
  assert.match(page, /No open tasks\./);
  assert.match(tasks, /completed_at > now\(\) - interval '24 hours'/);
  assert.match(tasks, /completed_at <= now\(\) - interval '24 hours'/);
  assert.match(tasks, /LIST_DONE_PAGE_SIZE = 20/);
  assert.match(tasks, /order by t\.completed_at desc, t\.id desc/);
});

test("Done section is collapsed by default, uses Show more, and has no emoji chrome", () => {
  assert.match(section, /useState\(false\)/);
  assert.match(section, /aria-expanded=\{open\}/);
  assert.match(section, /Show more/);
  assert.match(section, /Done · \{total\}/);
  assert.match(section, /loadListDoneAction/);
  assert.doesNotMatch(section, /[\u{1F300}-\u{1FAFF}]/u);
  assert.doesNotMatch(page, /[\u{1F300}-\u{1FAFF}]/u);
  assert.match(actions, /withFamily/);
  assert.match(actions, /getListDoneHistory\(s, \{ listId, before \}\)/);
});

test("Done toggle and Show more are 44px and full width at 360px", () => {
  assert.match(css, /\.list-done-toggle \{[^}]*min-height: 44px/);
  assert.match(css, /\.list-done-toggle \{[^}]*width: calc\(100% - 32px\)/);
  assert.match(css, /\.list-done-more \{[^}]*min-height: 44px/);
  assert.match(css, /\.list-done-more \{[^}]*width: calc\(100% - 32px\)/);
});

test("keyset cursor parses and rejects bad values", () => {
  const id = "0b7c6f2e-1111-4222-8333-444455556666";
  const at = new Date("2026-10-26T05:41:00.123Z");
  assert.deepEqual(parseCursor(makeCursor(at, id)), { at: "2026-10-26T05:41:00.123Z", id });
  for (const bad of [undefined, "", "x_y", "2026-10-26T05:41:00Z_notauuid", "'; drop table x;--_" + id]) {
    assert.equal(parseCursor(bad), null);
  }
});

test("doneRowProps uses the completed date, not the list name or due date", () => {
  const view = readFileSync(new URL("../../src/app/task-view.ts", import.meta.url), "utf8");
  assert.match(view, /export function doneRowProps/);
  assert.match(view, /shortDay\(t\.completedAt, now, tz, false\)/);
  assert.match(view, /done: true/);
  assert.match(view, /overdue: false/);
  assert.doesNotMatch(view.split("export function doneRowProps")[1], /showList \? t\.listName/);
  const when = shortDay(new Date("2026-11-16T20:00:00Z"), new Date("2026-11-18T20:00:00Z"), "America/Los_Angeles", false);
  assert.equal(when.text, "Mon");
});
