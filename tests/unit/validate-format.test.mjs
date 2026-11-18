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
  assert.equal(initial(" emma"), "E");
});

test("groupByAssignee: member order, then Together; counts open", () => {
  const t = (id, assigneeId, done = false) => ({ id, assigneeId, completedAt: done ? new Date() : null });
  const members = [{ userId: "m", displayName: "Mike", color: "#3b7bf6" }, { userId: "e", displayName: "Emma", color: "#ec4f9a" }];
  const g = groupByAssignee([t(1, null), t(2, "e"), t(3, "m", true), t(4, "m"), t(5, "gone")], members);
  assert.deepEqual(g.map((x) => [x.label, x.tasks.map((y) => y.id), x.left]), [["Mike", [3, 4], 1], ["Emma", [2], 1], ["Together", [1, 5], 2]]);
});

test("task color: override > assignee > Together(null); names; local due inputs", async () => {
  const { resolveColor, colorName, toLocalInputs } = await import("../../src/lib/task-color.ts");
  const m = new Map([["mike", "#3b7bf6"], ["emma", "#ec4f9a"]]);
  assert.equal(resolveColor("#22A565", "mike", m), "#22a565");
  assert.equal(resolveColor(null, "emma", m), "#ec4f9a");
  assert.equal(resolveColor(null, null, m), null);
  assert.equal(resolveColor(null, "gone", m), null);
  assert.equal(colorName("#3b7bf6"), "Blue");
  assert.equal(colorName("#123456"), "#123456");
  assert.equal(colorName(null), "Together");
  const tz = "America/Los_Angeles";
  assert.deepEqual(toLocalInputs(new Date("2026-10-28T03:00:00Z"), tz), { date: "2026-10-27", time: "20:00" });
  assert.deepEqual(toLocalInputs(new Date("2026-11-02T07:59:00Z"), tz), { date: "2026-11-01", time: "" }); // date-only, PST
  assert.deepEqual(toLocalInputs(new Date("2026-03-08T08:30:00Z"), tz), { date: "2026-03-08", time: "00:30" });
  assert.deepEqual(toLocalInputs(null, tz), { date: "", time: "" });
  for (const bad of ["red", "#12345", "#gggggg", "#1234567", "javascript:"]) assert.throws(() => cleanOptionalColor(bad), ValidationError);
});

test("recurrence: cleanRepeat, presets, nextDueDate", async () => {
  const { cleanRepeat, repeatPreset, describeRepeat, nextDueDate } = await import("../../src/lib/recurrence.ts");
  const { ValidationError } = await import("../../src/lib/validate.ts");
  assert.equal(cleanRepeat("none"), null);
  assert.equal(cleanRepeat(""), null);
  assert.deepEqual(cleanRepeat("weekdays"), { unit: "weekday", every: 1 });
  assert.deepEqual(cleanRepeat("custom", "3", "week"), { unit: "week", every: 3 });
  for (const [r, e, u] of [["hourly"], ["custom", "0", "day"], ["custom", "100", "day"], ["custom", "2.5", "day"], ["custom", "2", "weekday"], ["custom", "2", "year"]])
    assert.throws(() => cleanRepeat(r, e, u), ValidationError);
  assert.equal(repeatPreset({ unit: "month", every: 1 }), "monthly");
  assert.equal(repeatPreset({ unit: "day", every: 2 }), "custom");
  assert.equal(describeRepeat({ unit: "week", every: 2 }), "Every 2 weeks");
  const T = "2026-10-25"; // Sunday
  assert.equal(nextDueDate("2026-10-25", { unit: "day", every: 1 }, T), "2026-10-26");
  assert.equal(nextDueDate("2026-10-20", { unit: "day", every: 1 }, T), "2026-10-25", "overdue catches up to today, no backlog");
  assert.equal(nextDueDate("2026-10-23", { unit: "weekday", every: 1 }, "2026-10-23"), "2026-10-26", "Fri -> Mon");
  assert.equal(nextDueDate("2026-10-25", { unit: "week", every: 2 }, T), "2026-11-08");
  assert.equal(nextDueDate("2026-01-31", { unit: "month", every: 1 }, "2026-01-31"), "2026-02-28", "clamped");
  assert.equal(nextDueDate("2027-12-15", { unit: "month", every: 1 }, T), "2028-01-15", "future due steps once, year rollover");
  assert.equal(nextDueDate(null, { unit: "day", every: 3 }, T), "2026-10-28", "no due date -> from today");
});

test("checklist/comment helpers", async () => {
  const { cleanItemTitle, cleanComment, checklistLabel, moveItem, commentTime } = await import("../../src/lib/checklist.ts");
  const { ValidationError } = await import("../../src/lib/validate.ts");
  assert.equal(cleanItemTitle("  Buy   milk "), "Buy milk");
  for (const bad of ["", "   ", null, 5, "x".repeat(201)]) assert.throws(() => cleanItemTitle(bad), ValidationError);
  assert.equal(cleanComment(" On it!\nTomorrow "), "On it!\nTomorrow");
  for (const bad of ["", " ", undefined, "x".repeat(501)]) assert.throws(() => cleanComment(bad), ValidationError);
  assert.equal(checklistLabel(0, 0), null);
  assert.equal(checklistLabel(2, 5), "☑ 2 of 5");
  assert.deepEqual(moveItem(["a", "b", "c"], "b", -1), ["b", "a", "c"]);
  assert.deepEqual(moveItem(["a", "b", "c"], "c", 1), ["a", "b", "c"]);
  assert.deepEqual(moveItem(["a", "b", "c"], "a", -1), ["a", "b", "c"]);
  assert.deepEqual(moveItem(["a", "b"], "zz", 1), ["a", "b"]);
  assert.equal(commentTime(new Date("2026-10-26T04:41:00Z"), "America/Los_Angeles"), "Oct 25, 9:41 PM");
});

test("activity: wording, excerpt, cursor, day labels", async () => {
  const { describeEvent, excerpt, dayLabel, timeLabel } = await import("../../src/lib/activity-text.ts");
  const { parseCursor, makeCursor } = await import("../../src/lib/data/activity.ts");
  const names = new Map([["m", "Mike"], ["e", "Emma"]]);
  const d = (type, taskTitle, meta = {}) => describeEvent({ type, taskTitle, meta }, names);
  assert.equal(d("task_created", "Trash", { list: "Home" }), "added “Trash” to Home");
  assert.equal(d("task_completed", "Trash"), "completed “Trash”");
  assert.equal(d("task_uncompleted", "Trash"), "marked “Trash” not done");
  assert.equal(d("task_reassigned", "Trash", { from: "m", to: null }), "moved “Trash” from Mike to Together");
  assert.equal(d("task_reassigned", "Trash", { from: "gone", to: "e" }), "moved “Trash” from a former member to Emma");
  assert.equal(d("task_deleted", "Trash"), "deleted “Trash”");
  assert.equal(d("list_created", null, { name: "Garden", emoji: "🌱" }), "created the list 🌱 Garden");
  assert.equal(d("comment_posted", "Trash", { excerpt: "on it" }), "commented on “Trash”: “on it”");
  assert.equal(d("checklist_checked", "Groceries", { item: "Milk" }), "checked off “Milk” in “Groceries”");
  assert.equal(excerpt("  a\n\nb  "), "a b");
  assert.equal(excerpt("x".repeat(100)).length, 80);
  const e = { createdAt: new Date("2026-10-26T05:41:00.123Z"), id: "0b7c6f2e-1111-4222-8333-444455556666" };
  assert.deepEqual(parseCursor(makeCursor(e.createdAt, e.id)), { at: "2026-10-26T05:41:00.123Z", id: e.id });
  for (const bad of [undefined, "", "x_y", "2026-10-26T05:41:00Z_notauuid", "'; drop table x;--_" + e.id]) assert.equal(parseCursor(bad), null);
  const tz = "America/Los_Angeles", now = new Date("2026-10-26T06:00:00Z"); // Oct 25, 11 PM PDT
  assert.equal(dayLabel(new Date("2026-10-26T05:00:00Z"), now, tz), "Today");
  assert.equal(dayLabel(new Date("2026-10-25T05:00:00Z"), now, tz), "Yesterday");
  assert.equal(dayLabel(new Date("2026-10-20T05:00:00Z"), now, tz), "Mon, Oct 19");
  assert.equal(timeLabel(new Date("2026-10-26T04:41:00Z"), tz), "9:41 PM");
});
