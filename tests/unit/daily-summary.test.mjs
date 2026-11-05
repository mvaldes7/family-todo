import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cleanTimeZone, isCronAuthorized, isSummaryDue, isSummarySendEnabled, localParts, summarize, summaryPayload } from "../../src/lib/daily-summary.ts";
import { runDailySummary } from "../../src/lib/server/daily-summary-core.ts";

const LA = "America/Los_Angeles";

test("cron schedules cover 9 AM LA in both PDT (16 UTC) and PST (17 UTC)", () => {
  const crons = JSON.parse(readFileSync("vercel.json", "utf8")).crons.map((c) => c.schedule).sort();
  assert.deepEqual(crons, ["0 16 * * *", "0 17 * * *"]);
  // PDT (July): 16:00Z is 9 AM, 17:00Z is 10 AM. PST (January): 16:00Z is 8 AM, 17:00Z is 9 AM.
  assert.equal(localParts(new Date("2026-07-01T16:00:00Z"), LA).hour, 9);
  assert.equal(localParts(new Date("2026-01-15T17:00:00Z"), LA).hour, 9);
  assert.equal(localParts(new Date("2026-01-15T16:00:00Z"), LA).hour, 8);
});

test("idempotent guard: exactly one send per local day across both crons, DST both ways", () => {
  for (const day of ["2026-07-01", "2026-01-15", "2026-03-08", "2026-11-01"]) { // incl. DST switch days
    let sent = null, sends = 0;
    for (const h of [16, 17]) for (const m of [0, 59]) { // Hobby cron can fire any time within the hour
      const now = new Date(`${day}T${h}:${String(m).padStart(2, "0")}:00Z`);
      if (isSummaryDue(now, LA, sent)) { sends++; sent = localParts(now, LA).date; }
    }
    assert.equal(sends, 1, day);
    assert.equal(sent, day);
  }
});

test("opt-out and outside the window are never due", () => {
  assert.equal(isSummaryDue(new Date("2026-07-01T16:30:00Z"), LA, null, false), false);
  assert.equal(isSummaryDue(new Date("2026-07-01T15:30:00Z"), LA, null), false, "8:30 AM");
  assert.equal(isSummaryDue(new Date("2026-07-01T19:00:00Z"), LA, null), false, "noon");
});

test("time zone: invalid falls back to LA", () => {
  assert.equal(cleanTimeZone("Not/AZone"), LA);
  assert.equal(cleanTimeZone(undefined), LA);
  assert.equal(cleanTimeZone("America/New_York"), "America/New_York");
});

test("summary: own + Together, overdue and due today, in the user's zone; empty => no push", () => {
  const now = new Date("2026-07-01T16:00:00Z"); // 9 AM LA, July 1
  const tasks = [
    { title: "Milk", assigneeId: "me", dueAt: new Date("2026-07-02T05:00:00Z") }, // 10 PM July 1 LA: today
    { title: "Trash", assigneeId: null, dueAt: new Date("2026-06-30T20:00:00Z") }, // overdue, Together
    { title: "Theirs", assigneeId: "other", dueAt: new Date("2026-07-01T20:00:00Z") },
    { title: "Done", assigneeId: "me", dueAt: new Date("2026-07-01T20:00:00Z"), completedAt: new Date() },
    { title: "Someday", assigneeId: "me", dueAt: null },
  ];
  const s = summarize(tasks, "me", now, LA);
  assert.deepEqual(s.dueToday.map((t) => t.title), ["Milk"]);
  assert.deepEqual(s.overdue.map((t) => t.title), ["Trash"]);
  const p = summaryPayload(s);
  assert.equal(p.title, "Good morning: 1 task due today, 1 overdue");
  assert.equal(p.url, "/my-tasks");
  assert.equal(summaryPayload(summarize([], "me", now, LA)), null);
});

test("env gates: send flag off by default; cron needs the secret", () => {
  assert.equal(isSummarySendEnabled({}), false);
  assert.equal(isSummarySendEnabled({ DAILY_SUMMARY_SEND: "true" }), false);
  assert.equal(isSummarySendEnabled({ DAILY_SUMMARY_SEND: "1" }), true);
  assert.equal(isCronAuthorized("Bearer ", {}), false);
  assert.equal(isCronAuthorized(null, { CRON_SECRET: "s" }), false);
  assert.equal(isCronAuthorized("Bearer s", { CRON_SECRET: "s" }), true);
});

test("run: flag off or no VAPID never touches the DB", async () => {
  const boom = () => { throw new Error("db touched"); };
  const deps = { vapid: { publicKey: "p", privateKey: "k", subject: "mailto:x" }, sendEnabled: false, runAsSystem: boom, runAs: boom, sendOne: boom };
  assert.equal((await runDailySummary(new Date(), deps)).status, "disabled");
  assert.equal((await runDailySummary(new Date(), { ...deps, sendEnabled: true, vapid: null })).status, "disabled");
});
