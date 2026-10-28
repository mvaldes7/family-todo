import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays, bucket, dayKey, EVERYONE, forPerson, parseRange, shortDay, weekBounds } from "../../src/lib/my-tasks.ts";

const tz = "America/Los_Angeles";
const D = (iso) => new Date(iso);
const t = (id, { due = null, done = null, who = null } = {}) => ({ id, dueAt: due && D(due), completedAt: done && D(done), assigneeId: who });
const ids = (xs) => xs.map((x) => x.id);

test("week is Monday-Sunday in the family timezone", () => {
  // Tue Oct 27 2026, 8 AM PDT
  assert.deepEqual(weekBounds(D("2026-10-27T15:00:00Z"), tz), { start: "2026-10-26", end: "2026-11-01" });
  // Monday 00:30 PDT is still Monday locally (UTC already Monday 07:30)
  assert.deepEqual(weekBounds(D("2026-10-26T07:30:00Z"), tz), { start: "2026-10-26", end: "2026-11-01" });
  // Sunday 11 PM PDT = Monday 06:00 UTC: still last week locally
  assert.deepEqual(weekBounds(D("2026-10-26T06:00:00Z"), tz), { start: "2026-10-19", end: "2026-10-25" });
  assert.equal(addDays("2026-03-07", 2), "2026-03-09");
});

test("DST fall-back (Sun Nov 1 2026): late-night tasks stay on the local day", () => {
  const now = D("2026-11-02T07:30:00Z"); // Sun Nov 1, 11:30 PM PST
  assert.equal(dayKey(now, tz), "2026-11-01");
  assert.deepEqual(weekBounds(now, tz), { start: "2026-10-26", end: "2026-11-01" });
  const tasks = [
    t("sun-2359", { due: "2026-11-02T07:59:00Z" }), // Nov 1 23:59 PST -> today
    t("mon-0001", { due: "2026-11-02T08:01:00Z" }), // Nov 2 00:01 PST -> next week
    t("sun-0130-pdt", { due: "2026-11-01T08:30:00Z" }), // Nov 1 01:30 PDT (before the switch) -> today
  ];
  assert.deepEqual(ids(bucket(tasks, "today", now, tz).todo), ["sun-2359", "sun-0130-pdt"]);
  assert.deepEqual(ids(bucket(tasks, "week", now, tz).todo), ["sun-2359", "sun-0130-pdt"]);
});

test("DST spring-forward (Sun Mar 8 2026): week boundary is local midnight Monday", () => {
  const now = D("2026-03-08T10:00:00Z"); // Sun Mar 8, 3 AM PDT
  assert.deepEqual(weekBounds(now, tz), { start: "2026-03-02", end: "2026-03-08" });
  const tasks = [
    t("sun-late", { due: "2026-03-09T06:59:00Z" }), // Sun 23:59 PDT
    t("mon-early", { due: "2026-03-09T07:30:00Z" }), // Mon 00:30 PDT
    t("done-mon", { done: "2026-03-02T08:30:00Z" }), // Mon Mar 2 00:30 PST -> this week
    t("done-prev-sun", { done: "2026-03-02T07:30:00Z" }), // Sun Mar 1 23:30 PST -> last week
  ];
  const b = bucket(tasks, "week", now, tz);
  assert.deepEqual(ids(b.todo), ["sun-late"]);
  assert.deepEqual(ids(b.done), ["done-mon"]);
});

test("ranges: overdue in Today and This week; undated only in All; Done newest first", () => {
  const now = D("2026-10-27T15:00:00Z"); // Tue 8 AM PDT
  const tasks = [
    t("overdue", { due: "2026-10-20T16:00:00Z" }),
    t("today", { due: "2026-10-28T03:00:00Z" }), // Tue 8 PM
    t("thu", { due: "2026-10-29T16:00:00Z" }),
    t("next-mon", { due: "2026-11-02T17:00:00Z" }),
    t("undated"),
    t("done-today-early", { done: "2026-10-27T14:00:00Z" }),
    t("done-today-late", { done: "2026-10-27T14:30:00Z" }),
    t("done-mon", { done: "2026-10-26T18:00:00Z" }),
    t("done-last-week", { done: "2026-10-24T18:00:00Z" }),
  ];
  const today = bucket(tasks, "today", now, tz);
  assert.deepEqual(ids(today.todo), ["overdue", "today"]);
  assert.deepEqual(ids(today.done), ["done-today-late", "done-today-early"]);
  const week = bucket(tasks, "week", now, tz);
  assert.deepEqual(ids(week.todo), ["overdue", "today", "thu"]);
  assert.deepEqual(ids(week.done), ["done-today-late", "done-today-early", "done-mon"]);
  const all = bucket(tasks, "all", now, tz);
  assert.deepEqual(ids(all.todo), ["overdue", "today", "thu", "next-mon", "undated"]);
  assert.equal(all.done.length, 4);
  assert.equal(parseRange("bogus"), "all");
  assert.equal(parseRange(undefined), "all");
  assert.equal(parseRange("all"), "all");
  assert.equal(parseRange("week"), "week");
  assert.equal(parseRange(["today"]), "all");
  assert.equal(parseRange("today"), "today");
});

test("Together tasks show under both people and Everyone", () => {
  const tasks = [t("mike", { who: "m" }), t("emma", { who: "e" }), t("together")];
  assert.deepEqual(ids(forPerson(tasks, "m")), ["mike", "together"]);
  assert.deepEqual(ids(forPerson(tasks, "e")), ["emma", "together"]);
  assert.deepEqual(ids(forPerson(tasks, EVERYONE)), ["mike", "emma", "together"]);
});

test("shortDay labels match the mockup", () => {
  const now = D("2026-10-27T15:00:00Z"); // Tue 8 AM PDT
  assert.deepEqual(shortDay(D("2026-10-28T03:00:00Z"), now, tz, true), { text: "Today 8 PM", urgent: false });
  assert.deepEqual(shortDay(D("2026-10-28T06:59:00Z"), now, tz, true), { text: "Today", urgent: false }); // all-day today: not overdue, so not red
  assert.equal(shortDay(D("2026-10-29T06:59:00Z"), now, tz, true).text, "Tomorrow");
  assert.equal(shortDay(D("2026-10-30T06:59:00Z"), now, tz, true).text, "Thu");
  assert.equal(shortDay(D("2026-11-01T06:59:00Z"), now, tz, true).text, "Sat");
  assert.equal(shortDay(D("2026-11-03T07:59:00Z"), now, tz, true).text, "Nov 2");
  assert.deepEqual(shortDay(D("2026-10-20T16:00:00Z"), now, tz, true), { text: "Oct 20 9 AM", urgent: true });
  assert.equal(shortDay(D("2026-10-26T18:00:00Z"), now, tz, false).text, "Yesterday");
  assert.equal(shortDay(D("2026-10-27T14:00:00Z"), now, tz, false).text, "Today");
});
