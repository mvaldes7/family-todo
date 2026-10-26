import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanDue, cleanEmoji, cleanText, cleanOptionalColor, isUuid, ValidationError } from "../../src/lib/validate.ts";
import { formatDue, initial } from "../../src/lib/format.ts";
import { groupByAssignee } from "../../src/lib/data/tasks.ts";

test("cleanEmoji: default, emoji ok, letters rejected", () => {
  assert.equal(cleanEmoji(""), "📋");
  assert.equal(cleanEmoji(" 🏠 "), "🏠");
  assert.equal(cleanEmoji("👨‍👩‍👧"), "👨‍👩‍👧");
  assert.throws(() => cleanEmoji("ab"), ValidationError);
  assert.throws(() => cleanEmoji("<s>"), ValidationError);
});

test("cleanDue: date/time combos", () => {
  assert.equal(cleanDue("", ""), null);
  assert.equal(cleanDue("2026-10-27", ""), "2026-10-27T23:59");
  assert.equal(cleanDue("2026-10-27", "20:00"), "2026-10-27T20:00");
  assert.throws(() => cleanDue("", "20:00"), ValidationError);
  assert.throws(() => cleanDue("2026-13-40", ""), ValidationError);
  assert.throws(() => cleanDue("2026-10-27", "25:00"), ValidationError);
  assert.throws(() => cleanDue("2026-10-27'; drop", ""), ValidationError);
});

test("cleanText / cleanOptionalColor / isUuid", () => {
  assert.equal(cleanText("  ", "Notes", 5), null);
  assert.throws(() => cleanText("123456", "Notes", 5), ValidationError);
  assert.equal(cleanOptionalColor(""), null);
  assert.equal(cleanOptionalColor("#ABCDEF"), "#abcdef");
  assert.throws(() => cleanOptionalColor("red"), ValidationError);
  assert.ok(isUuid("8f14e45f-ceea-467f-a0d6-1a2b3c4d5e6f"));
  assert.ok(!isUuid("x"));
});

test("formatDue in the family's timezone", () => {
  const tz = "America/Los_Angeles";
  const now = new Date("2026-10-27T15:00:00Z"); // 8:00 AM PDT Tue
  assert.deepEqual(formatDue(new Date("2026-10-28T03:00:00Z"), now, tz), { text: "Due 8:00 PM", overdue: false });
  assert.deepEqual(formatDue(new Date("2026-10-28T06:59:00Z"), now, tz), { text: "Due today", overdue: false });
  assert.equal(formatDue(new Date("2026-10-28T19:00:00Z"), now, tz).text, "Due tomorrow 12:00 PM");
  assert.equal(formatDue(new Date("2026-10-30T16:00:00Z"), now, tz).text, "Due Fri 9:00 AM");
  assert.deepEqual(formatDue(new Date("2026-10-26T16:00:00Z"), now, tz), { text: "Overdue · yesterday", overdue: true });
  assert.equal(formatDue(new Date("2026-11-20T16:00:00Z"), now, tz).text, "Due Nov 20");
  assert.equal(initial(" wife"), "W");
});

test("groupByAssignee: member order, then Together; counts open", () => {
  const t = (id, assigneeId, done = false) => ({ id, assigneeId, completedAt: done ? new Date() : null });
  const members = [{ userId: "m", displayName: "Mike", color: "#3b7bf6" }, { userId: "w", displayName: "Wife", color: "#ec4f9a" }];
  const g = groupByAssignee([t(1, null), t(2, "w"), t(3, "m", true), t(4, "m"), t(5, "gone")], members);
  assert.deepEqual(g.map((x) => [x.label, x.tasks.map((y) => y.id), x.left]), [["Mike", [3, 4], 1], ["Wife", [2], 1], ["Together", [1, 5], 2]]);
});
