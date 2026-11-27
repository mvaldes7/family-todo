// Per-task alerts against the real DB (app_rw + RLS): trigger fire times, reschedule, dedupe claim, recipients.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import pg from "pg";
import { withUser } from "../../src/db/with-user.ts";
import { savePushSubscription } from "../../src/lib/data/push.ts";
import { createTask, deleteTask, setTaskDone, updateTask, getTask } from "../../src/lib/data/tasks.ts";
import { claimTaskAlerts, getFamilyAlertTimes, getTaskAlertsEnabled, setTaskAlertsEnabled } from "../../src/lib/data/task-alerts.ts";
import { familySchedule } from "../../src/lib/server/alert-gate-core.ts";
import { runTaskAlerts } from "../../src/lib/server/task-alerts-core.ts";

const OWNER_URL = process.env.DATABASE_URL;
const APP_PW = "ci-only-" + randomBytes(6).toString("hex");
const vapid = { publicKey: "pub", privateKey: "priv", subject: "mailto:t@example.test" };
const R = randomBytes(3).toString("hex");
const [A, B, C] = ["ta1", "ta2", "ta3"].map((x) => `${x}-${R}`);
let owner, app, fam, list;
const as = (uid, fn) => withUser(app, uid, fn);
const S = (uid, fn) => as(uid, (tx) => fn({ tx, userId: uid, familyId: fam }));
const system = async (fn) => { await app.query("begin"); try { const r = await fn(app); await app.query("commit"); return r; } catch (e) { await app.query("rollback"); throw e; } };
const row = async (id) => (await owner.query("select alert, alert2, alert_at, alert2_at, alert_sent_at, alert2_sent_at from tasks where id = $1", [id])).rows[0];
const iso = (d) => (d ? new Date(d).toISOString() : null);
const mine = (claims) => claims.filter((c) => c.familyId === fam);
const base = (o = {}) => ({ title: "Pick up", listId: list, assignee: A, ...o });

before(async () => {
  owner = new pg.Client({ connectionString: OWNER_URL });
  await owner.connect();
  await owner.query(`alter role app_rw login password '${APP_PW}'`);
  for (const id of [A, B, C]) await owner.query(`insert into "user"(id, name, email) values ($1, $1, $1 || '@example.test') on conflict do nothing`, [id]);
  const u = new URL(OWNER_URL); u.username = "app_rw"; u.password = APP_PW;
  app = new pg.Client({ connectionString: u.toString() });
  await app.connect();
  fam = await as(A, async (tx) => (await tx.query("select app.create_family('A','Ta','#3b7bf6') id")).rows[0].id);
  for (const id of [B, C]) await owner.query("insert into family_members(family_id,user_id,display_name,color) values ($1,$2,$2,'#ec4f9a')", [fam, id]);
  // A and B have devices; C has none.
  for (const uid of [A, B]) await as(uid, (tx) => savePushSubscription({ tx, userId: uid, familyId: fam }, { endpoint: `https://push.example.test/${uid}`, p256dh: "k", auth: "a" }));
  list = (await owner.query("select id from lists where family_id = $1 limit 1", [fam])).rows[0]?.id
    ?? (await owner.query("insert into lists(family_id,name) values ($1,'L') returning id", [fam])).rows[0].id;
});
after(async () => { await app?.end(); await owner?.end(); });

test("trigger computes fire times in the family zone (timed + all-day 9 AM)", async () => {
  const t = await S(A, (s) => createTask(s, base({ dueDate: "2026-07-15", dueTime: "17:30", alert: "15m", alert2: "1d" })));
  let r = await row(t);
  assert.deepEqual([r.alert, r.alert2], ["15m", "1d"]);
  assert.equal(iso(r.alert_at), "2026-07-16T00:15:00.000Z");
  assert.equal(iso(r.alert2_at), "2026-07-15T00:30:00.000Z");
  const d = await S(A, (s) => createTask(s, base({ dueDate: "2026-07-15", alert: "day", alert2: "2d" })));
  r = await row(d);
  assert.equal(iso(r.alert_at), "2026-07-15T16:00:00.000Z");
  assert.equal(iso(r.alert2_at), "2026-07-13T16:00:00.000Z");
  // Timed code on an all-day task is dropped by the app; no date -> no alert.
  const n = await S(A, (s) => createTask(s, base({ dueDate: "2026-07-15", alert: "5m" })));
  assert.equal((await row(n)).alert, null);
  const nd = await S(A, (s) => createTask(s, base({ alert: "at" })));
  assert.equal((await row(nd)).alert, null);
  assert.deepEqual([(await S(A, (s) => getTask(s, t))).alert], ["15m"]);
  // DST: Mar 9 10:00 PDT, 2 days before = Mar 7 10:00 PST.
  const dst = await S(A, (s) => createTask(s, base({ dueDate: "2026-03-09", dueTime: "10:00", alert: "2d" })));
  assert.equal(iso((await row(dst)).alert_at), "2026-03-07T18:00:00.000Z");
  for (const id of [t, d, n, nd, dst]) await S(A, (s) => deleteTask(s, id));
});

test("app_rw can set alert codes but not fire/sent times; sent_at can't be forged", async () => {
  const t = await S(A, (s) => createTask(s, base({ dueDate: "2099-01-01", dueTime: "09:00", alert: "at" })));
  await assert.rejects(as(A, (tx) => tx.query("update tasks set alert_sent_at = now() where id = $1", [t])), /permission/);
  await assert.rejects(as(A, (tx) => tx.query("update tasks set alert_at = now() where id = $1", [t])), /permission/);
  await assert.rejects(as(A, (tx) => tx.query("update tasks set alert = 'soon' where id = $1", [t])), /check constraint/);
  await S(A, (s) => deleteTask(s, t));
});

test("claim: only from the system context; once per alert; assignee else creator; skips done, opted-out, device-less", async () => {
  const due = new Date("2026-07-20T17:00:00Z"); // 10:00 PDT
  const now = new Date("2026-07-20T16:47:00Z"); // 13 min before: '15m' is due, 'at' is not
  const mk = (o) => S(A, (s) => createTask(s, base({ dueDate: "2026-07-20", dueTime: "10:00", alert: "15m", ...o })));
  const forA = await mk({});
  const together = await mk({ assignee: "together" }); // -> creator A
  const forB = await S(B, (s) => createTask(s, base({ assignee: B, dueDate: "2026-07-20", dueTime: "10:00", alert: "15m", alert2: "at" })));
  const forC = await mk({ assignee: C }); // C has no device
  const done = await mk({});
  await S(A, (s) => setTaskDone(s, done, true));
  const gone = await mk({});
  await S(A, (s) => deleteTask(s, gone));

  assert.deepEqual(await as(A, (tx) => claimTaskAlerts(tx, now, 60)), [], "signed-in callers can't claim");
  await S(B, (s) => setTaskAlertsEnabled(s, false));
  assert.equal(await S(B, getTaskAlertsEnabled), false);
  let c = mine(await system((tx) => claimTaskAlerts(tx, now, 60)));
  assert.deepEqual(c.map((x) => [x.taskId, x.userId, x.slot]).sort(), [[forA, A, 1], [together, A, 1]].sort());
  assert.equal(iso(c[0].dueAt), iso(due));
  assert.equal(c[0].timeZone, "America/Los_Angeles");
  assert.deepEqual(mine(await system((tx) => claimTaskAlerts(tx, now, 60))), [], "second run: nothing (dedupe)");

  await S(B, (s) => setTaskAlertsEnabled(s, true));
  c = mine(await system((tx) => claimTaskAlerts(tx, new Date("2026-07-20T17:01:00Z"), 60)));
  assert.deepEqual(c.map((x) => [x.taskId, x.slot]).sort(), [[forB, 1], [forB, 2]].sort(), "B's both alerts once B opts back in");
  assert.ok((await row(forC)).alert_sent_at === null, "C (no device) never claimed");

  // Stale: far past the window -> never sent.
  const old = await mk({ dueDate: "2026-07-01" });
  assert.deepEqual(mine(await system((tx) => claimTaskAlerts(tx, new Date("2026-07-20T18:00:00Z"), 60))).filter((x) => x.taskId === old), []);
  for (const id of [forA, together, forB, forC, done, old]) await S(A, (s) => deleteTask(s, id));
});

test("editing the time or alert reschedules (clears sent_at); unrelated edits don't", async () => {
  const t = await S(A, (s) => createTask(s, base({ dueDate: "2026-08-01", dueTime: "10:00", alert: "at" })));
  await system((tx) => claimTaskAlerts(tx, new Date("2026-08-01T17:00:30Z"), 60));
  assert.ok((await row(t)).alert_sent_at, "sent");
  await S(A, (s) => updateTask(s, t, base({ title: "Renamed", dueDate: "2026-08-01", dueTime: "10:00", alert: "at" })));
  assert.ok((await row(t)).alert_sent_at, "same fire time: still sent");
  await S(A, (s) => updateTask(s, t, base({ dueDate: "2026-08-01", dueTime: "11:00", alert: "at" })));
  let r = await row(t);
  assert.equal(r.alert_sent_at, null);
  assert.equal(iso(r.alert_at), "2026-08-01T18:00:00.000Z");
  await S(A, (s) => updateTask(s, t, base({ dueDate: "2026-08-01", dueTime: "11:00", alert: "" })));
  r = await row(t);
  assert.deepEqual([r.alert, r.alert_at], [null, null], "None clears it");
  await S(A, (s) => deleteTask(s, t));
});

test("repeat: the next occurrence carries the alert with a new fire time", async () => {
  const t = await S(A, (s) => createTask(s, base({ dueDate: "2099-05-01", dueTime: "08:00", alert: "1h", repeat: "daily" })));
  const next = await S(A, (s) => setTaskDone(s, t, true));
  const r = await row(next);
  assert.equal(r.alert, "1h");
  assert.equal(iso(r.alert_at), "2099-05-02T14:00:00.000Z");
  assert.equal(r.alert_sent_at, null);
  for (const id of [next, t]) await S(A, (s) => deleteTask(s, id));
});

test("run: declarative payload to the recipient's own devices, once; disabled = no claim", async () => {
  const t = await S(A, (s) => createTask(s, base({ title: "Dentist", assignee: B, dueDate: "2026-09-01", dueTime: "15:00", alert: "30m" })));
  const calls = [];
  const deps = { vapid, sendEnabled: true, origin: "https://ft.example", runAsSystem: system, runAs: as, sendOne: async (tg, body) => { calls.push([tg.userId, JSON.parse(body)]); } };
  const now = new Date("2026-09-01T21:31:00Z"); // 14:31 PDT
  const off = await runTaskAlerts(now, { ...deps, sendEnabled: false });
  assert.equal(off.status, "disabled");
  assert.equal((await row(t)).alert_sent_at, null, "disabled run claims nothing");
  await runTaskAlerts(now, deps);
  const got = calls.filter(([u]) => u.endsWith(R));
  assert.deepEqual(got.map(([u]) => u), [B]);
  assert.equal(got[0][1].web_push, 8030);
  assert.equal(got[0][1].notification.title, "Dentist");
  assert.equal(got[0][1].notification.body, "Due 3:00 PM");
  assert.equal(got[0][1].notification.navigate, `https://ft.example/tasks/${t}`);
  calls.length = 0;
  await runTaskAlerts(new Date("2026-09-01T21:36:00Z"), deps);
  assert.equal(calls.filter(([u]) => u.endsWith(R)).length, 0, "idempotent");
  await S(A, (s) => deleteTask(s, t));
});

test("alert gate: family fire times are unsent, open, opted-in only; a run returns the next schedule", async () => {
  const after0 = new Date("2031-01-01T00:00:00Z");
  const mk = (uid, o) => S(uid, (s) => createTask(s, base({ assignee: uid, dueDate: "2031-02-01", dueTime: "10:00", alert: "at", ...o })));
  const a1 = await mk(A, { alert2: "1h" }); // 18:00Z and 17:00Z (PST)
  const a2 = await mk(A, { dueDate: "2031-02-02", dueTime: "", alert: "day" }); // all-day: 9 AM PST = 17:00Z
  const done = await mk(A, { dueDate: "2031-02-03" });
  await S(A, (s) => setTaskDone(s, done, true));
  const c1 = await mk(C, { dueDate: "2031-02-04" }); // C opted out below
  await S(C, (s) => setTaskAlertsEnabled(s, false));
  const mineOnly = (times) => times.filter((t) => t < Date.parse("2031-03-01"));
  const times = mineOnly(await S(B, (s) => getFamilyAlertTimes(s, after0, 26)));
  assert.deepEqual(times.map((t) => new Date(t).toISOString()),
    ["2031-02-01T17:00:00.000Z", "2031-02-01T18:00:00.000Z", "2031-02-02T17:00:00.000Z"], "any member sees the family schedule");
  // Outsider: not a member -> no schedule at all.
  const X = `tax-${R}`;
  await owner.query(`insert into "user"(id, name, email) values ($1, $1, $1 || '@example.test') on conflict do nothing`, [X]);
  assert.equal(await as(X, (tx) => familySchedule(tx, { familyId: fam, userId: X }, after0, new Date())), null);
  // A run at the first fire time sends it and returns the next one for the woken family (no polling needed).
  const now = new Date("2031-02-01T17:00:30Z");
  const deps = { vapid, sendEnabled: true, origin: "https://ft.example", runAsSystem: system, runAs: as, sendOne: async () => {} };
  const res = await runTaskAlerts(now, deps, [{ familyId: fam, userId: B }]);
  assert.equal(res.claimedThrough, now.toISOString());
  const sched = res.schedules.find((x) => x.familyId === fam);
  assert.deepEqual(mineOnly(sched.times).map((t) => new Date(t).toISOString()), ["2031-02-01T18:00:00.000Z", "2031-02-02T17:00:00.000Z"]);
  await S(C, (s) => setTaskAlertsEnabled(s, true));
  for (const id of [a1, a2, done, c1]) await S(A, (s) => deleteTask(s, id));
  await owner.query(`delete from "user" where id = $1`, [X]);
});
