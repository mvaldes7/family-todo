// Alert gate: the Worker calls the app (and so wakes Neon) only when an alert is due. All I/O mocked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker, { AlertGate, bearerOk, callTaskAlerts } from "../../workers/task-alerts/index.mjs";
import * as workerModule from "../../workers/task-alerts/index.mjs";
import * as gate from "../../workers/task-alerts/gate.mjs";
import { buildSchedule, gateScheduleUrl, GATE_MAX_FAMILIES_PER_RUN, GATE_MAX_TIMES, parseGateFamilies } from "../../src/lib/alert-gate.ts";
import { pushSchedule } from "../../src/lib/server/alert-gate-core.ts";
import { handleTaskAlerts } from "../../src/lib/server/task-alerts-handler.ts";
import { alertFireAt, CLAIM_WINDOW_MINUTES } from "../../src/lib/task-alerts.ts";

const SECRET = "unit-test-only";
const env = { TASK_ALERTS_URL: "https://family-todo-sable.vercel.app/api/cron/task-alerts", CRON_SECRET: SECRET };
const F1 = "0b6f4c1e-1111-4222-8333-944455556666", F2 = "1c7f4c1e-1111-4222-8333-944455556666";
const T0 = Date.parse("2026-11-27T20:00:00Z"); // 12:00 PM PST
const MIN = 60_000;

/** A Durable Object harness: fake storage + alarm, controllable clock, mocked app. */
function harness(app) {
  const store = new Map(); let alarmAt = null; let clock = T0;
  const calls = [], lines = [];
  const ctx = { storage: {
    get: async (k) => structuredClone(store.get(k)), put: async (k, v) => { store.set(k, structuredClone(v)); },
    setAlarm: async (t) => { alarmAt = t; }, deleteAlarm: async () => { alarmAt = null; },
  } };
  const fetcher = async (url, init) => { calls.push({ url, body: JSON.parse(init.body), at: clock }); return app(JSON.parse(init.body), clock); };
  const obj = new AlertGate(ctx, env, { now: () => clock, fetcher, pause: async () => {}, log: (l) => lines.push(JSON.parse(l)) });
  const h = {
    obj, calls, lines,
    get alarmAt() { return alarmAt; }, get now() { return clock; }, set now(t) { clock = t; },
    state: () => store.get("state"),
    schedule: (familyId, times, extra = {}) => obj.fetch(new Request("https://alert-gate/schedule", { method: "POST",
      body: JSON.stringify({ familyId, userId: "user_1", computedAt: clock, times, truncated: false, ...extra }) })),
    /** Advance the clock, firing the alarm whenever it comes due (like the platform). */
    async runUntil(t) {
      while (alarmAt !== null && alarmAt <= t) { clock = Math.max(clock, alarmAt); alarmAt = null; await obj.alarm(); }
      clock = t;
    },
  };
  return h;
}

/** App mock with a DB-like claim: sends each fire time once if within the 60-min window. Returns the next schedule. */
function fakeApp(db) {
  const sent = [];
  const app = (body, now) => {
    for (const [fid, times] of Object.entries(db)) {
      for (const t of times) if (t <= now && t > now - CLAIM_WINDOW_MINUTES * MIN && !sent.some((s) => s.fid === fid && s.t === t)) sent.push({ fid, t, at: now });
    }
    const schedules = body.families.map(({ familyId, userId }) => ({ familyId, userId, computedAt: now,
      times: (db[familyId] ?? []).filter((t) => t > now), truncated: false }));
    return Response.json({ status: "ok", claimed: 0, sent: 0, noDevice: 0, failed: 0, expired: 0, claimedThrough: new Date(now).toISOString(), schedules });
  };
  return { app, sent };
}

test("idle: no schedule means no alarm and zero app calls, ever", async () => {
  const h = harness(() => { throw new Error("must not call app"); });
  await h.schedule(F1, []);
  assert.equal(h.alarmAt, null);
  await h.runUntil(T0 + 7 * 24 * 60 * MIN);
  assert.equal(h.calls.length, 0);
  // Even a spurious alarm with nothing due does not call the app.
  await h.obj.alarm();
  assert.equal(h.calls.length, 0);
});

test("one due alert = one app call at its time (+grace); the next alarm comes from the app's fresh schedule", async () => {
  const at1 = T0 + 30 * MIN, at2 = T0 + 3 * 60 * MIN;
  const { app, sent } = fakeApp({ [F1]: [at1, at2] });
  const h = harness(app);
  await h.schedule(F1, [at1, at2]);
  assert.equal(h.alarmAt, at1 + gate.GRACE_MS);
  await h.runUntil(at1 - 1);
  assert.equal(h.calls.length, 0, "nothing before it's due");
  await h.runUntil(at2 + 10 * MIN);
  assert.equal(h.calls.length, 2);
  assert.deepEqual(h.calls.map((c) => c.at), [at1 + gate.GRACE_MS, at2 + gate.GRACE_MS]);
  assert.deepEqual(h.calls[0].body, { families: [{ familyId: F1, userId: "user_1" }] });
  assert.deepEqual(sent.map((s) => s.t), [at1, at2]);
  assert.equal(h.alarmAt, null, "nothing left: no alarm");
  assert.doesNotMatch(JSON.stringify(h.lines), new RegExp(`${F1}|user_1|${SECRET}`), "logs carry counts only");
});

test("repeat: completing a recurring task pushes the next occurrence, which then fires", async () => {
  const day = 24 * 60 * MIN, first = T0 + 60 * MIN;
  const db = { [F1]: [first] };
  const { app, sent } = fakeApp(db);
  const h = harness(app);
  await h.schedule(F1, [first]);
  await h.runUntil(first + 5 * MIN);
  // User completes it; the repeat creates tomorrow's occurrence and the write path syncs the gate.
  db[F1] = [first + day];
  await h.schedule(F1, [first + day]);
  await h.runUntil(first + day + 5 * MIN);
  assert.deepEqual(sent.map((s) => s.t), [first, first + day]);
  assert.equal(h.calls.length, 2);
});

test("late/missed alarm: overdue alerts within 60 min are sent once; older ones are dropped without calling", async () => {
  const at = T0 + 10 * MIN;
  const { app, sent } = fakeApp({ [F1]: [at] });
  const h = harness(app);
  await h.schedule(F1, [at]);
  h.now = at + 40 * MIN; // alarm delivered 40 min late
  await h.obj.alarm(); await h.obj.alarm(); // and delivered twice (at-least-once)
  assert.equal(h.calls.length, 1, "duplicate delivery does not call twice");
  assert.deepEqual(sent.map((s) => s.t), [at]);

  const h2 = harness(() => { throw new Error("must not call app for stale alerts"); });
  await h2.schedule(F1, [at]);
  h2.now = at + 61 * MIN;
  await h2.obj.alarm();
  assert.equal(h2.calls.length, 0);
  assert.equal(h2.alarmAt, null);
});

test("already-claimed (e.g. no-device) fire times re-sent by a later write do not re-wake the app", async () => {
  const at = T0 + 10 * MIN;
  const h = harness((body, now) => Response.json({ status: "ok", claimedThrough: new Date(now).toISOString(), schedules: [] }));
  await h.schedule(F1, [at]);
  await h.runUntil(at + MIN);
  assert.equal(h.calls.length, 1);
  await h.schedule(F1, [at]); // page-load sync still sees it unsent (recipient has no device)
  assert.equal(h.alarmAt, null);
  await h.runUntil(at + 59 * MIN);
  assert.equal(h.calls.length, 1);
});

test("failure: backoff 5/10/20/40 min, then stale times drop; never a tight loop", async () => {
  const at = T0 + 10 * MIN;
  const h = harness(() => new Response("down", { status: 500 }));
  await h.schedule(F1, [at]);
  await h.runUntil(at + 3 * 60 * MIN);
  const gaps = h.calls.map((c, i, a) => (i ? c.at - a[i - 1].at : 0)).filter((_, i) => i % 3 === 0 && i > 0).map((g) => g / MIN);
  // 3 attempts per wake (in-request retries), wakes after 5, 10, 20 min; the next would be past the 60-min window.
  assert.equal(h.calls.length, 4 * 3);
  assert.deepEqual(gaps, [5, 10, 20]);
  assert.equal(h.alarmAt, null, "stale: gave up");
});

test("disabled app (TASK_ALERTS_SEND off) consumes the due time: no retries", async () => {
  const at = T0 + 10 * MIN;
  const h = harness(() => Response.json({ status: "disabled" }));
  await h.schedule(F1, [at, at + 60 * MIN]);
  await h.runUntil(at + 5 * MIN);
  assert.equal(h.calls.length, 1);
  assert.equal(h.alarmAt, at + 60 * MIN + gate.GRACE_MS);
});

test("coalescing + min gap: alerts for two families a few seconds apart = one call", async () => {
  const at = T0 + 10 * MIN;
  const { app } = fakeApp({ [F1]: [at], [F2]: [at + 5_000] });
  const h = harness(app);
  await h.schedule(F1, [at]); await h.schedule(F2, [at + 5_000]);
  await h.runUntil(at + 5 * MIN);
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].body.families.length, 2);
});

test("daily awake budget caps worst-case Neon wakeups (12 isolated wakes/day = 60 min)", async () => {
  const times = Array.from({ length: 25 }, (_, i) => T0 + (i + 1) * 6 * MIN); // 25 isolated alerts, 6 min apart
  const { app, sent } = fakeApp({ [F1]: times });
  const h = harness(app);
  await h.schedule(F1, times.slice(0, 25));
  const midnight = Date.parse("2026-11-28T00:00:00Z");
  await h.runUntil(midnight - 1);
  const used = h.calls.length;
  assert.equal(used, gate.DAILY_AWAKE_BUDGET_MS / gate.AUTOSUSPEND_MS, `calls ${used}`);
  assert.ok(h.alarmAt === null || h.alarmAt >= midnight, "over budget: nothing more until the next UTC day");
  assert.equal(h.state().budgetUsedMs <= gate.DAILY_AWAKE_BUDGET_MS, true);
  assert.equal(sent.length, used);
});

test("schedule input is validated; stale snapshots can't overwrite newer ones", async () => {
  const now = T0;
  assert.equal(gate.cleanSchedule({ familyId: "nope", userId: "u", computedAt: now, times: [] }, now), null);
  assert.equal(gate.cleanSchedule({ familyId: F1, userId: "u u", computedAt: now, times: [] }, now), null);
  assert.equal(gate.cleanSchedule({ familyId: F1, userId: "u", computedAt: now, times: Array(26).fill(now) }, now), null);
  assert.equal(gate.cleanSchedule({ familyId: F1, userId: "u", computedAt: now, times: ["x"] }, now), null);
  let s = gate.applySchedule(gate.emptyState(), gate.cleanSchedule({ familyId: F1, userId: "u", computedAt: now, times: [now + 2 * MIN] }, now), now);
  s = gate.applySchedule(s, gate.cleanSchedule({ familyId: F1, userId: "u", computedAt: now - 1000, times: [now + 9 * MIN] }, now), now);
  assert.deepEqual(s.families[F1].times, [now + 2 * MIN]);
  assert.equal(gate.STALE_MS, CLAIM_WINDOW_MINUTES * MIN, "gate stale window = app claim window");
  assert.equal(gate.MAX_TIMES, GATE_MAX_TIMES);
  assert.equal(gate.MAX_FAMILIES_PER_CALL, GATE_MAX_FAMILIES_PER_RUN);
});

test("timezone: fire times are absolute instants from the same rule as the DB (all-day 9 AM local, DST-safe)", () => {
  const tz = "America/Los_Angeles";
  const allDayPst = alertFireAt(new Date("2026-12-02T07:59:00Z"), "day", tz); // Dec 1 23:59 PST
  const timedPdt = alertFireAt(new Date("2026-03-09T17:00:00Z"), "2d", tz); // Mar 9 10:00 PDT -> Mar 7 10:00 PST
  const sch = buildSchedule({ familyId: F1, userId: "u" }, [timedPdt.getTime(), allDayPst.getTime(), allDayPst.getTime()], T0);
  assert.deepEqual(sch.times.map((t) => new Date(t).toISOString()), ["2026-03-07T18:00:00.000Z", "2026-12-01T17:00:00.000Z"]);
  const many = buildSchedule({ familyId: F1, userId: "u" }, Array.from({ length: 30 }, (_, i) => T0 + i), T0);
  assert.equal(many.times.length, GATE_MAX_TIMES); assert.equal(many.truncated, true);
});

test("guard: wrangler config has no cron and a SQLite Durable Object; scheduled() never calls the app", async () => {
  const raw = readFileSync(new URL("../../workers/task-alerts/wrangler.jsonc", import.meta.url), "utf8");
  const cfg = JSON.parse(raw.replace(/^\s*\/\/.*$/gm, ""));
  assert.deepEqual(cfg.triggers, { crons: [] }, "no cron triggers: the alert gate alarm replaces */5 polling");
  assert.doesNotMatch(raw.replace(/^\s*\/\/.*$/gm, ""), /\*\/\d+/, "no */N schedule anywhere in the config");
  assert.deepEqual(cfg.durable_objects.bindings, [{ name: "ALERT_GATE", class_name: "AlertGate" }]);
  assert.deepEqual(cfg.migrations, [{ tag: "v1", new_sqlite_classes: ["AlertGate"] }], "SQLite-backed (Workers Free)");
  assert.equal(cfg.vars.TASK_ALERTS_URL, env.TASK_ALERTS_URL);
  const wf = readFileSync(new URL("../../.github/workflows/task-alerts.yml", import.meta.url), "utf8");
  assert.doesNotMatch(wf, /^\s*schedule:/m, "GitHub fallback stays manual-only");
  const vercel = JSON.parse(readFileSync(new URL("../../vercel.json", import.meta.url), "utf8"));
  assert.ok(!vercel.crons.some((c) => c.path.includes("task-alerts")), "no Vercel cron on task-alerts");

  const realFetch = globalThis.fetch; let fetches = 0;
  globalThis.fetch = async () => { fetches++; return new Response("{}"); };
  const log = console.log; console.log = () => {};
  try {
    for (let i = 0; i < 288; i++) await worker.scheduled({ scheduledTime: T0 + i * 5 * MIN }, { ...env, ALERT_GATE: { get() { throw new Error("no"); } } }, {});
  } finally { globalThis.fetch = realFetch; console.log = log; }
  assert.equal(fetches, 0, "a re-added */5 cron is inert");
  await assert.rejects(callTaskAlerts(env, { families: [] }, { fetcher: async () => { fetches++; } , log: () => {} }), /no due alert/);
  await assert.rejects(callTaskAlerts(env, undefined, { fetcher: async () => { fetches++; }, log: () => {} }), /no due alert/);
  assert.equal(fetches, 0, "callTaskAlerts refuses without a due gate");
});

test("Worker routes: only authenticated /v1/schedule and /v1/status reach the gate", async () => {
  const seen = [];
  const e = { ...env, ALERT_GATE: { idFromName: (n) => n, get: () => ({ fetch: async (url, init) => { seen.push([url, init.method, init.body]); return Response.json({ status: "ok" }); } }) } };
  const req = (path, init = {}) => worker.fetch(new Request(`https://family-todo-task-alerts.x.workers.dev${path}`, init), e);
  assert.equal((await req("/")).status, 404);
  assert.equal((await req("/v1/schedule")).status, 404, "GET schedule");
  assert.equal((await req("/v1/schedule", { method: "POST", body: "{}" })).status, 401);
  assert.equal((await req("/v1/schedule", { method: "POST", body: "{}", headers: { authorization: "Bearer wrong" } })).status, 401);
  assert.equal((await req("/v1/schedule", { method: "POST", body: "x".repeat(9000), headers: { authorization: `Bearer ${SECRET}` } })).status, 413);
  assert.equal((await req("/v1/schedule", { method: "POST", body: "{\"a\":1}", headers: { authorization: `Bearer ${SECRET}` } })).status, 200);
  assert.equal((await req("/v1/status", { headers: { authorization: `Bearer ${SECRET}` } })).status, 200);
  assert.deepEqual(seen.map(([u, m]) => [u, m]), [["https://alert-gate/schedule", "POST"], ["https://alert-gate/status", "GET"]]);
  assert.equal(await bearerOk(`Bearer ${SECRET}`, SECRET), true);
  assert.equal(await bearerOk(`Bearer ${SECRET}`, ""), false);
});

test("app: gate URL allowlist, woken-family parsing, schedule push never throws or leaks", async () => {
  assert.equal(gateScheduleUrl({}), null);
  assert.equal(gateScheduleUrl({ TASK_ALERT_GATE_URL: "https://evil.example" }), null);
  assert.equal(gateScheduleUrl({ TASK_ALERT_GATE_URL: "http://family-todo-task-alerts.acct.workers.dev" }), null);
  assert.equal(gateScheduleUrl({ TASK_ALERT_GATE_URL: "https://family-todo-task-alerts.acct.workers.dev/" }), "https://family-todo-task-alerts.acct.workers.dev/v1/schedule");
  assert.deepEqual(parseGateFamilies({ families: [{ familyId: F1.toUpperCase(), userId: "u1" }, { familyId: F1, userId: "u1" }, { familyId: "x", userId: "u" }, null] }), [{ familyId: F1, userId: "u1" }]);
  assert.deepEqual(parseGateFamilies(null), []);
  const lines = []; let n = 0;
  const sch = buildSchedule({ familyId: F1, userId: "u1" }, [T0], T0);
  assert.equal(await pushSchedule(sch, { url: "https://g.test", secret: SECRET, log: (l) => lines.push(l), fetcher: async () => { n++; throw new Error(`boom ${SECRET}`); } }), false);
  assert.equal(n, 2);
  assert.equal(await pushSchedule(sch, { url: "https://g.test", secret: SECRET, log: (l) => lines.push(l), fetcher: async (_u, init) => { assert.equal(init.redirect, "manual"); return new Response("ok"); } }), true);
  assert.doesNotMatch(lines.join("\n"), new RegExp(`${SECRET}|${F1}`));
});

test("route: gate body reaches run; logs carry counts, never schedule ids", async () => {
  const lines = []; let woken;
  const res = await handleTaskAlerts(new Request("https://ft.test/api/cron/task-alerts", { method: "POST", headers: { authorization: `Bearer ${SECRET}` },
    body: JSON.stringify({ families: [{ familyId: F1, userId: "u1" }] }) }), {
    authorized: (a) => a === `Bearer ${SECRET}`, enabled: () => true, log: (l) => lines.push(l),
    run: async (_now, w) => { woken = w; return { status: "ok", claimed: 0, sent: 0, noDevice: 0, failed: 0, expired: 0, claimedThrough: new Date(T0).toISOString(), schedules: [{ familyId: F1, userId: "u1", computedAt: T0, times: [T0], truncated: false }] }; },
  });
  assert.deepEqual(woken, [{ familyId: F1, userId: "u1" }]);
  assert.equal((await res.json()).schedules.length, 1);
  assert.doesNotMatch(lines.join("\n"), new RegExp(`${F1}|u1`));
  assert.match(lines[0], /"schedules":1/);
});

test("Worker module exports only handlers/classes (workerd rejects other named exports at startup)", () => {
  for (const [name, value] of Object.entries(workerModule)) {
    assert.ok(name === "default" ? typeof value.fetch === "function" : typeof value === "function", name);
  }
});
