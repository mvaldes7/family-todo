// Per-task alerts: fire times (mirrors app.task_alert_at), validation, payloads, and wiring.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ALL_DAY_ALERTS, TIMED_ALERTS, alertFireAt, alertOptions, cleanAlerts, declarativePayload, isAllDay,
  isTaskAlertsSendEnabled, taskAlertPayload, zonedToUtc,
} from "../../src/lib/task-alerts.ts";

const LA = "America/Los_Angeles";
const iso = (d) => d?.toISOString() ?? null;
// 2026-07-15 17:30 PDT = 00:30Z next day.
const TIMED = new Date("2026-07-16T00:30:00Z");
// All-day: 23:59 local on 2026-07-15 (PDT).
const ALL_DAY = new Date("2026-07-16T06:59:00Z");

test("picker options match the spec", () => {
  assert.deepEqual(TIMED_ALERTS.map((o) => o.label), [
    "At time of task", "5 minutes before", "15 minutes before", "30 minutes before", "1 hour before", "2 hours before", "1 day before", "2 days before"]);
  assert.deepEqual(ALL_DAY_ALERTS.map((o) => o.label), ["On day (9 AM)", "1 day before (9 AM)", "2 days before (9 AM)"]);
  assert.equal(alertOptions(true), TIMED_ALERTS);
  assert.equal(alertOptions(false), ALL_DAY_ALERTS);
});

test("timed offsets", () => {
  assert.equal(iso(alertFireAt(TIMED, "at", LA)), "2026-07-16T00:30:00.000Z");
  assert.equal(iso(alertFireAt(TIMED, "5m", LA)), "2026-07-16T00:25:00.000Z");
  assert.equal(iso(alertFireAt(TIMED, "15m", LA)), "2026-07-16T00:15:00.000Z");
  assert.equal(iso(alertFireAt(TIMED, "30m", LA)), "2026-07-16T00:00:00.000Z");
  assert.equal(iso(alertFireAt(TIMED, "1h", LA)), "2026-07-15T23:30:00.000Z");
  assert.equal(iso(alertFireAt(TIMED, "2h", LA)), "2026-07-15T22:30:00.000Z");
  assert.equal(iso(alertFireAt(TIMED, "1d", LA)), "2026-07-15T00:30:00.000Z");
  assert.equal(iso(alertFireAt(TIMED, "2d", LA)), "2026-07-14T00:30:00.000Z");
  assert.equal(alertFireAt(TIMED, "day", LA), null, "all-day code on a timed task never fires");
  assert.equal(alertFireAt(null, "at", LA), null);
  assert.equal(alertFireAt(TIMED, null, LA), null);
});

test("all-day options fire at 9 AM local", () => {
  assert.ok(isAllDay(ALL_DAY, LA) && !isAllDay(TIMED, LA));
  assert.equal(iso(alertFireAt(ALL_DAY, "day", LA)), "2026-07-15T16:00:00.000Z");
  assert.equal(iso(alertFireAt(ALL_DAY, "1d", LA)), "2026-07-14T16:00:00.000Z");
  assert.equal(iso(alertFireAt(ALL_DAY, "2d", LA)), "2026-07-13T16:00:00.000Z");
  assert.equal(alertFireAt(ALL_DAY, "5m", LA), null, "timed code on an all-day task never fires");
  // Month boundary: due Aug 1 all-day, 2 days before = Jul 30 9 AM PDT.
  assert.equal(iso(alertFireAt(new Date("2026-08-02T06:59:00Z"), "2d", LA)), "2026-07-30T16:00:00.000Z");
});

test("DST: day-before alerts keep wall-clock time; 9 AM stays 9 AM", () => {
  // Spring forward Sun 2026-03-08. Due Mon Mar 9 10:00 PDT (17:00Z); 1 day before = Sun 10:00 PDT (17:00Z),
  // 2 days before = Sat Mar 7 10:00 PST (18:00Z).
  const due = new Date("2026-03-09T17:00:00Z");
  assert.equal(iso(alertFireAt(due, "1d", LA)), "2026-03-08T17:00:00.000Z");
  assert.equal(iso(alertFireAt(due, "2d", LA)), "2026-03-07T18:00:00.000Z");
  // Fall back Sun 2026-11-01. All-day due Mon Nov 2 (23:59 PST = 07:59Z Nov 3); 2 days before = Sat Oct 31 9 AM PDT.
  const allDay = new Date("2026-11-03T07:59:00Z");
  assert.ok(isAllDay(allDay, LA));
  assert.equal(iso(alertFireAt(allDay, "day", LA)), "2026-11-02T17:00:00.000Z");
  assert.equal(iso(alertFireAt(allDay, "2d", LA)), "2026-10-31T16:00:00.000Z");
  // Hour offsets are absolute across the change: due Sun Mar 8 4:00 AM PDT (11:00Z), 2h before = 09:00Z.
  assert.equal(iso(alertFireAt(new Date("2026-03-08T11:00:00Z"), "2h", LA)), "2026-03-08T09:00:00.000Z");
  assert.equal(iso(zonedToUtc(2026, 12, 25, 9, 0, LA)), "2026-12-25T17:00:00.000Z");
});

test("cleanAlerts: needs a date, fits the task kind, second alert needs a first", () => {
  assert.deepEqual(cleanAlerts("15m", "1d", null), { alert: null, alert2: null });
  assert.deepEqual(cleanAlerts("15m", "1d", { date: "2026-07-15", time: "17:30" }), { alert: "15m", alert2: "1d" });
  assert.deepEqual(cleanAlerts("15m", "15m", { date: "2026-07-15", time: "17:30" }), { alert: "15m", alert2: null });
  assert.deepEqual(cleanAlerts("15m", null, { date: "2026-07-15", time: "" }), { alert: null, alert2: null });
  assert.deepEqual(cleanAlerts("day", "2d", { date: "2026-07-15", time: "" }), { alert: "day", alert2: "2d" });
  assert.deepEqual(cleanAlerts("", "2d", { date: "2026-07-15", time: "" }), { alert: "2d", alert2: null });
  assert.deepEqual(cleanAlerts("bogus", { x: 1 }, { date: "2026-07-15", time: "09:00" }), { alert: null, alert2: null });
});

test("payload: title + due time, opens the task; declarative shape with absolute navigate", () => {
  const now = new Date("2026-07-15T23:30:00Z");
  const p = taskAlertPayload({ taskId: "abc", title: "Pick up Emma", dueAt: TIMED }, now, LA);
  assert.deepEqual(p, { title: "Pick up Emma", body: "Due 5:30 PM", url: "/tasks/abc" });
  const d = declarativePayload(p, "https://family-todo.example");
  assert.equal(d.web_push, 8030);
  assert.equal(d.notification.navigate, "https://family-todo.example/tasks/abc");
  assert.equal(d.notification.title, "Pick up Emma");
  assert.equal(d.url, "/tasks/abc");
  assert.equal(taskAlertPayload({ taskId: "a", title: "x".repeat(200), dueAt: TIMED }, now, LA).title.length, 80);
});

test("sending is off by default", () => {
  assert.equal(isTaskAlertsSendEnabled({}), false);
  assert.equal(isTaskAlertsSendEnabled({ TASK_ALERTS_SEND: "true" }), false);
  assert.equal(isTaskAlertsSendEnabled({ TASK_ALERTS_SEND: "1" }), true);
});

test("scheduler is gated off and not on Vercel cron", () => {
  const wf = readFileSync(new URL("../../.github/workflows/task-alerts.yml", import.meta.url), "utf8");
  assert.doesNotMatch(wf, /schedule:|cron:/);
  const config = JSON.parse(readFileSync(new URL("../../workers/task-alerts/wrangler.jsonc", import.meta.url), "utf8").replace(/^\s*\/\/.*$/gm, ""));
  // No polling cron: the AlertGate Durable Object alarm wakes the app only when an alert is due.
  assert.deepEqual(config.triggers.crons, []);
  assert.match(wf, /if: vars\.FAMILY_TODO_TASK_ALERTS == 'true'/);
  assert.doesNotMatch(readFileSync(new URL("../../vercel.json", import.meta.url), "utf8"), /task-alerts/);
});

test("service worker: defers to declarative push, reads nested notification, same-origin only", () => {
  const sw = readFileSync(new URL("../../public/sw.js", import.meta.url), "utf8");
  assert.match(sw, /if \(e\.notification\) return;/);
  assert.match(sw, /d\.notification/);
  assert.match(sw, /url\.origin === self\.location\.origin/);
});

test("alert picker: re-syncs its selects after React's post-Save form reset (Alert stayed None after Save)", () => {
  const src = readFileSync(new URL("../../src/app/alert-picker.tsx", import.meta.url), "utf8");
  assert.match(src, /useEffect\(\(\) => \{\s*if \(r1\.current && r1\.current\.value !== v1\) r1\.current\.value = v1;\s*if \(r2\.current && r2\.current\.value !== v2\) r2\.current\.value = v2;\s*\}\);/);
  assert.match(src, /<select ref=\{name === "alert" \? r1 : r2\} name=\{name\} value=\{value\}/);
  // hooks run before the early return (rules of hooks)
  assert.ok(src.indexOf("useEffect(") < src.indexOf("if (!hasDate) return null;"));
});
