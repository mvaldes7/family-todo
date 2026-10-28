import { test } from "node:test";
import assert from "node:assert/strict";
import { countsLine, safeTimeZone, sectionFor, sectionRange, sectionize, todayView, todoLine } from "../../src/lib/today-sections.ts";

const LA = "America/Los_Angeles";
// Local wall time in LA -> Date (offset given explicitly so tests don't depend on the box zone).
const at = (iso) => new Date(iso);
const t = (due, done = null) => ({ dueAt: due ? at(due) : null, completedAt: done ? at(done) : null });
// Mon Oct 26 2026, 10:00 AM PDT.
const MON = at("2026-10-26T10:00:00-07:00");

test("buckets from a Monday: overdue, today, this week, next week, later, none", () => {
  const cases = [
    ["2026-10-25T23:59:00-07:00", "overdue"], // Sun yesterday
    ["2026-10-26T08:00:00-07:00", "today"],   // earlier today: stays Today
    ["2026-10-26T23:59:00-07:00", "today"],
    ["2026-10-27T00:00:00-07:00", "week"],
    ["2026-11-01T23:59:00-08:00", "week"],    // Sun (after DST ends Nov 1)
    ["2026-11-02T00:00:00-08:00", "next"],    // Mon
    ["2026-11-08T23:59:00-08:00", "next"],    // Sun
    ["2026-11-09T00:00:00-08:00", "later"],
    ["2026-11-19T23:59:00-08:00", "later"],
  ];
  for (const [due, want] of cases) assert.equal(sectionFor(t(due), MON, LA), want, due);
  assert.equal(sectionFor(t(null), MON, LA), "none");
});

test("done tasks are never Overdue (finished late -> Today); otherwise by due date", () => {
  assert.equal(sectionFor(t("2026-10-24T09:00:00-07:00", "2026-10-26T07:00:00-07:00"), MON, LA), "today");
  assert.equal(sectionFor(t("2026-10-29T09:00:00-07:00", "2026-10-26T07:00:00-07:00"), MON, LA), "week");
});

test("Sunday: today is the last day, so This week is empty and Next week is the coming Mon-Sun", () => {
  const SUN = at("2026-11-01T21:00:00-08:00");
  assert.equal(sectionFor(t("2026-11-01T23:59:00-08:00"), SUN, LA), "today");
  assert.equal(sectionFor(t("2026-11-02T09:00:00-08:00"), SUN, LA), "next");
  assert.equal(sectionFor(t("2026-11-08T23:59:00-08:00"), SUN, LA), "next");
  assert.equal(sectionFor(t("2026-11-09T09:00:00-08:00"), SUN, LA), "later");
  const secs = sectionize([t("2026-11-02T09:00:00-08:00"), t("2026-11-01T23:59:00-08:00")], SUN, LA);
  assert.deepEqual(secs.map((s) => s.key), ["today", "next"]);
  assert.equal(sectionRange("next", SUN, LA), "Nov 2–8");
});

test("day boundaries use the family zone, not UTC (late evening and DST day)", () => {
  // 11:30 PM PDT Mon is already Tue in UTC: still Today for the family.
  const lateMon = at("2026-10-26T23:30:00-07:00");
  assert.equal(sectionFor(t("2026-10-26T23:59:00-07:00"), lateMon, LA), "today");
  assert.equal(sectionFor(t("2026-10-27T00:30:00-07:00"), lateMon, LA), "week");
  // DST ends Sun Nov 1 at 2 AM; a 25-hour day must not shift tasks.
  const dstSun = at("2026-11-01T01:30:00-08:00"); // second 1:30 AM
  assert.equal(sectionFor(t("2026-11-01T23:59:00-08:00"), dstSun, LA), "today");
  assert.equal(sectionFor(t("2026-10-31T23:59:00-07:00"), dstSun, LA), "overdue");
  // Spring forward (Mar 8 2026, Sun): Mon Mar 9 is next week.
  assert.equal(sectionFor(t("2026-03-09T09:00:00-07:00"), at("2026-03-08T12:00:00-07:00"), LA), "next");
  // Another zone: same instant, different day.
  assert.equal(sectionFor(t("2026-10-27T03:00:00Z"), at("2026-10-26T12:00:00Z"), "Europe/London"), "week");
  assert.equal(sectionFor(t("2026-10-27T03:00:00Z"), at("2026-10-26T12:00:00Z"), LA), "today");
});

test("sectionize keeps order, drops empty sections; counts say what they count", () => {
  const tasks = [t("2026-11-19T23:59:00-08:00"), t(null), t("2026-10-20T09:00:00-07:00"), t("2026-10-26T18:00:00-07:00"),
    t("2026-10-29T09:00:00-07:00"), t("2026-10-26T09:00:00-07:00", "2026-10-26T09:30:00-07:00")];
  const secs = sectionize(tasks, MON, LA);
  assert.deepEqual(secs.map((s) => [s.key, s.tasks.length]), [["overdue", 1], ["today", 2], ["week", 1], ["later", 1], ["none", 1]]);
  assert.deepEqual(secs.map((s) => s.label), ["Overdue", "Today", "This week", "Later", "No due date"]);
  assert.equal(todoLine(tasks, MON, LA), "5 to do · 1 overdue");
  assert.deepEqual(sectionize([], MON, LA), []);
});

test("range labels and zone fallback", () => {
  assert.equal(sectionRange("week", MON, LA), "Tue–Sun");
  assert.equal(sectionRange("week", at("2026-10-31T10:00:00-07:00"), LA), "Sun");
  assert.equal(sectionRange("next", MON, LA), "Nov 2–8");
  assert.equal(sectionRange("next", at("2026-10-21T10:00:00-07:00"), LA), "Oct 26 – Nov 1");
  assert.equal(sectionRange("later", MON, LA), "after Nov 8");
  assert.equal(sectionRange("today", MON, LA), null);
  assert.equal(safeTimeZone("America/New_York"), "America/New_York");
  for (const bad of ["", null, "Mars/Base", 3]) assert.equal(safeTimeZone(bad), LA);
});

const tk = (id, due, done = null) => ({ id, ...t(due, done) });
const ids = (xs) => xs.map((x) => x.id);

test("Today view: only overdue + due today (incl. earlier today and checked-off), counts match", () => {
  const tasks = [
    tk("od", "2026-10-20T09:00:00-07:00"),
    tk("early", "2026-10-26T08:00:00-07:00"), // earlier today: due today, not overdue
    tk("tonight", "2026-10-26T23:59:00-07:00"),
    tk("done-today", "2026-10-26T09:00:00-07:00", "2026-10-26T09:30:00-07:00"),
    tk("done-late", "2026-10-24T09:00:00-07:00", "2026-10-26T07:00:00-07:00"),
    tk("tomorrow", "2026-10-27T09:00:00-07:00"),
    tk("done-tomorrow", "2026-10-27T09:00:00-07:00", "2026-10-26T07:00:00-07:00"),
    tk("undated", null),
  ];
  const v = todayView(tasks, MON, LA);
  assert.deepEqual(ids(v.due), ["od", "early", "tonight", "done-today", "done-late"]);
  assert.deepEqual([v.overdue, v.dueToday, v.done], [1, 2, 2]);
  assert.deepEqual(v.peek, []); // something is due, so no peek
  assert.equal(countsLine(v), "1 overdue · 2 due today · 2 done");
  assert.equal(countsLine({ overdue: 0, dueToday: 0, done: 0 }), "0 due today");
});

test("Tomorrow peek: shown only when nothing open is due; capped; empty when tomorrow is empty", () => {
  const tasks = [tk("a", "2026-10-27T08:00:00-07:00"), tk("b", "2026-10-27T12:00:00-07:00"), tk("c", "2026-10-27T23:59:00-07:00"),
    tk("d", "2026-10-27T23:00:00-07:00"), tk("wed", "2026-10-28T00:00:00-07:00"), tk("x", "2026-10-27T10:00:00-07:00", "2026-10-26T08:00:00-07:00")];
  const v = todayView(tasks, MON, LA);
  assert.deepEqual(v.due, []);
  assert.deepEqual(ids(v.peek), ["a", "b", "c"]);
  assert.equal(v.tomorrowCount, 4);
  // Only checked-off tasks due today: still "nothing due" -> peek shown.
  const v2 = todayView([tk("done", "2026-10-26T09:00:00-07:00", "2026-10-26T09:10:00-07:00"), tk("a", "2026-10-27T08:00:00-07:00")], MON, LA);
  assert.deepEqual([ids(v2.due), ids(v2.peek)], [["done"], ["a"]]);
  // Tomorrow empty too -> just the message.
  const v3 = todayView([tk("wed", "2026-10-28T09:00:00-07:00"), tk("undated", null)], MON, LA);
  assert.deepEqual([v3.due, v3.peek, v3.tomorrowCount], [[], [], 0]);
});

test("Tomorrow peek: Sunday rolls to Monday (next week), across DST and late at night", () => {
  // Sun Nov 1 2026 (DST ends 2 AM), 11:30 PM PST.
  const SUN = at("2026-11-01T23:30:00-08:00");
  const tasks = [tk("mon-am", "2026-11-02T00:30:00-08:00"), tk("mon-eod", "2026-11-02T23:59:00-08:00"), tk("tue", "2026-11-03T00:00:00-08:00")];
  assert.deepEqual(ids(todayView(tasks, SUN, LA).peek), ["mon-am", "mon-eod"]);
  // Sat Oct 31 PDT -> tomorrow is Sun Nov 1 (25-hour day): 00:30 PDT and 23:59 PST both count.
  const SAT = at("2026-10-31T20:00:00-07:00");
  const sunTasks = [tk("sun-early", "2026-11-01T00:30:00-07:00"), tk("sun-late", "2026-11-01T23:59:00-08:00"), tk("mon", "2026-11-02T00:00:00-08:00")];
  assert.deepEqual(ids(todayView(sunTasks, SAT, LA).peek), ["sun-early", "sun-late"]);
  // Spring forward: Sat Mar 7 -> Sun Mar 8 (23-hour day).
  const v = todayView([tk("sun", "2026-03-08T23:59:00-07:00"), tk("mon", "2026-03-09T00:00:00-07:00")], at("2026-03-07T22:00:00-08:00"), LA);
  assert.deepEqual(ids(v.peek), ["sun"]);
  // Sunday with tasks due earlier that day: Today, not overdue; no peek.
  const v4 = todayView([tk("sun-9am", "2026-11-01T09:00:00-08:00"), tk("mon", "2026-11-02T09:00:00-08:00")], SUN, LA);
  assert.deepEqual([ids(v4.due), v4.dueToday, v4.overdue, v4.peek], [["sun-9am"], 1, 0, []]);
});

test("My Tasks default (All) shows all six sections in order", async () => {
  const { bucket, parseRange } = await import("../../src/lib/my-tasks.ts");
  const tasks = [t(null), t("2026-11-19T23:59:00-08:00"), t("2026-11-03T09:00:00-08:00"), t("2026-10-29T09:00:00-07:00"),
    t("2026-10-26T18:00:00-07:00"), t("2026-10-20T09:00:00-07:00")].map((x) => ({ ...x, assigneeId: null }));
  const keys = (r) => sectionize(bucket(tasks, parseRange(r), MON, LA).todo, MON, LA).map((s) => s.key);
  assert.deepEqual(keys(undefined), ["overdue", "today", "week", "next", "later", "none"]);
  assert.deepEqual(keys("week"), ["overdue", "today", "week"]);
  assert.deepEqual(keys("today"), ["overdue", "today"]);
});

test("headerStats: counts, fraction, ring % and segments all agree", async () => {
  const { headerStats } = await import("../../src/lib/today-sections.ts");
  const h = headerStats({ overdue: 2, dueToday: 3, done: 2 });
  assert.deepEqual([h.overdue, h.todo, h.done, h.total, h.pct], [2, 3, 2, 7, 29]);
  assert.deepEqual(h.segments.map((s) => s.kind), ["done", "done", "over", "over", "todo", "todo", "todo"]);
  const e = headerStats({ overdue: 0, dueToday: 0, done: 0 });
  assert.deepEqual([e.total, e.pct, e.segments.length], [0, 0, 0]);
  const big = headerStats({ overdue: 5, dueToday: 0, done: 10 });
  assert.deepEqual(big.segments, [{ kind: "done", weight: 10 }, { kind: "over", weight: 5 }]);
  assert.equal(big.pct, 67);
  assert.equal(headerStats({ overdue: 0, dueToday: 0, done: 4 }).pct, 100);
});
