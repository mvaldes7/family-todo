// Clear due date / due time: cleanDue nulls due_at, alerts and (on date clear) Repeat reset, pipeline can't claim null due.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cleanDue, ValidationError } from "../../src/lib/validate.ts";
import { cleanAlerts } from "../../src/lib/task-alerts.ts";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

/** Mirrors dueParts() in src/lib/data/tasks.ts: cleanDue output -> alert picker's view. */
const dueParts = (due) => (due ? { date: due.slice(0, 10), time: due.endsWith("T23:59") ? "" : due.slice(11) } : null);

test("cleanDue: empty date (and whitespace/null) nulls due_at; time-only is rejected; date-only is end of day", () => {
  assert.equal(cleanDue("", ""), null);
  assert.equal(cleanDue("  ", "  "), null);
  assert.equal(cleanDue(null, null), null);
  assert.equal(cleanDue(undefined, undefined), null);
  assert.equal(cleanDue("2026-11-13", ""), "2026-11-13T23:59");
  assert.equal(cleanDue("2026-11-13", "  "), "2026-11-13T23:59");
  assert.equal(cleanDue("2026-11-13", "09:30"), "2026-11-13T09:30");
  assert.throws(() => cleanDue("", "09:30"), ValidationError);
  assert.throws(() => cleanDue("  ", "09:30"), ValidationError);
});

test("clearing the date drops both alerts; clearing only the time keeps date-only alerts and drops timed-only codes", () => {
  assert.deepEqual(cleanAlerts("15m", "1d", dueParts(cleanDue("", ""))), { alert: null, alert2: null });
  // Date-only (cleared time): due is 23:59, picker is all-day. 15m does not fit; 1d/2d/day do.
  assert.deepEqual(cleanAlerts("15m", "1d", dueParts(cleanDue("2026-11-13", ""))), { alert: "1d", alert2: null });
  assert.deepEqual(cleanAlerts("at", "5m", dueParts(cleanDue("2026-11-13", ""))), { alert: null, alert2: null });
  assert.deepEqual(cleanAlerts("day", "2d", dueParts(cleanDue("2026-11-13", ""))), { alert: "day", alert2: "2d" });
  assert.deepEqual(cleanAlerts("1d", "2d", dueParts(cleanDue("2026-11-13", ""))), { alert: "1d", alert2: "2d" });
  // Timed task still accepts 1d/2d with a time.
  assert.deepEqual(cleanAlerts("15m", "1d", dueParts(cleanDue("2026-11-13", "17:30"))), { alert: "15m", alert2: "1d" });
});

test("task detail: Clear due date empties date and time, resets Repeat to Never, and is a 44px labeled button", () => {
  const d = read("src/app/tasks/[id]/task-detail.tsx");
  const btn = read("src/app/due-clear.tsx");
  const css = read("src/app/globals.css");
  assert.match(d, /DueClearButton label="Clear due date"/);
  assert.match(d, /DueClearButton label="Clear due time"/);
  // Date clear also empties time and sets Repeat to Never (alerts unmount via hasDate).
  assert.match(d, /setDueDate\(""\); setDueTime\(""\); setRepeat\("none"\)/);
  // Time clear keeps the date.
  assert.match(d, /label="Clear due time" onClick=\{\(\) => setDueTime\(""\)\}/);
  assert.match(d, /name="dueDate" value=\{dueDate\}/);
  assert.match(d, /name="dueTime" value=\{dueTime\}/);
  assert.match(btn, /aria-label=\{label\}/);
  assert.match(btn, /<button type="button" className="clear-due"/);
  assert.doesNotMatch(btn, /[\u{1F300}-\u{1FAFF}]/u, "no emoji in the clear control");
  assert.match(css, /\.clear-due \{[^}]*width: 44px; height: 44px/);
  assert.match(css, /\.row:has\(\.due-in\) \{ flex-wrap: nowrap; \}/, "Due row stays on one line");
});

test("add-task sheet has the same clear date (empties time, Repeat -> Never) and clear time controls", () => {
  const s = read("src/app/add-task.tsx");
  assert.match(s, /DueClearButton label="Clear due date"/);
  assert.match(s, /DueClearButton label="Clear due time"/);
  assert.match(s, /setDueDate\(""\); setDueTime\(""\); setRepeat\("none"\)/);
  assert.match(s, /label="Clear due time" onClick=\{\(\) => setDueTime\(""\)\}/);
  assert.match(s, /name="dueDate" value=\{dueDate\}/);
  assert.match(s, /name="dueTime" value=\{dueTime\}/);
  assert.match(s, /<select name="repeat" value=\{repeat\}/);
  assert.match(s, /setDueDate\(""\); setDueTime\(""\)/, "form reset clears both fields");
});

test("create/update pass due + alerts through cleanDue and cleanAlerts (empty date -> null due_at and null alerts)", () => {
  const tasks = read("src/lib/data/tasks.ts");
  for (const fn of ["export async function createTask", "export async function updateTask"]) {
    const start = tasks.indexOf(fn);
    assert.ok(start >= 0, fn);
    const body = tasks.slice(start, start + 1600);
    assert.match(body, /const due = cleanDue\(input\.dueDate, input\.dueTime\)/);
    assert.match(body, /const al = cleanAlerts\(input\.alert, input\.alert2, dueParts\(due\)\)/);
  }
  assert.match(tasks, /dueParts = \(due: string \| null\) => \(due \? \{ date: due\.slice\(0, 10\), time: due\.endsWith\("T23:59"\) \? "" : due\.slice\(11\) \} : null\)/);
});

test("alert pipeline: null due_at cannot be claimed; changing fire time (including to null) clears sent_at", () => {
  const sql = read("drizzle/0011_task_alerts.sql");
  assert.match(sql, /WHEN p_due IS NULL OR p_code IS NULL THEN NULL/);
  assert.match(sql, /AND t\.alert_at <= p_now AND t\.alert_at > p_now - p_window/);
  assert.match(sql, /AND t\.alert2_at <= p_now AND t\.alert2_at > p_now - p_window/);
  assert.match(sql, /IF NEW\.alert_at IS DISTINCT FROM OLD\.alert_at THEN NEW\.alert_sent_at := NULL/);
  assert.match(sql, /IF NEW\.alert2_at IS DISTINCT FROM OLD\.alert2_at THEN NEW\.alert2_sent_at := NULL/);
  // Claim also requires a non-null fire time via the inequalities; a NULL due_at yields NULL alert_at.
  const core = read("src/lib/server/task-alerts-core.ts");
  assert.match(core, /claimTaskAlerts\(tx, now, CLAIM_WINDOW_MINUTES\)/);
});
