// Daily summary claim + run against the real DB (app_rw + RLS), web-push mocked.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import pg from "pg";
import { withUser } from "../../src/db/with-user.ts";
import { savePushSubscription } from "../../src/lib/data/push.ts";
import { claimDailySummaries, getSummaryPrefs, setSummaryPrefs } from "../../src/lib/data/daily-summary.ts";
import { runDailySummary } from "../../src/lib/server/daily-summary-core.ts";

const OWNER_URL = process.env.DATABASE_URL;
const APP_PW = "ci-only-" + randomBytes(6).toString("hex");
const vapid = { publicKey: "pub", privateKey: "priv", subject: "mailto:t@example.test" };
let owner, app, fam, list;
const R = randomBytes(3).toString("hex");
const [D1, D2, D3] = ["ds1", "ds2", "ds3"].map((x) => `${x}-${R}`);
const as = (uid, fn) => withUser(app, uid, fn);
const system = async (fn) => { await app.query("begin"); try { const r = await fn(app); await app.query("commit"); return r; } catch (e) { await app.query("rollback"); throw e; } };
const PDT_9AM = new Date("2026-07-01T16:05:00Z"), PDT_10AM = new Date("2026-07-01T17:05:00Z");

before(async () => {
  owner = new pg.Client({ connectionString: OWNER_URL });
  await owner.connect();
  await owner.query(`alter role app_rw login password '${APP_PW}'`);
  for (const id of [D1, D2, D3]) await owner.query(`insert into "user"(id, name, email) values ($1, $1, $1 || '@example.test') on conflict do nothing`, [id]);
  const u = new URL(OWNER_URL); u.username = "app_rw"; u.password = APP_PW;
  app = new pg.Client({ connectionString: u.toString() });
  await app.connect();
  fam = await as(D1, async (tx) => (await tx.query("select app.create_family('D','Ds','#3b7bf6') id")).rows[0].id);
  for (const id of [D2, D3]) await owner.query("insert into family_members(family_id,user_id,display_name,color) values ($1,$2,$2,'#ec4f9a')", [fam, id]);
  // ds1, ds2 have devices; ds3 has none.
  for (const uid of [D1, D2]) await as(uid, (tx) => savePushSubscription({ tx, userId: uid, familyId: fam }, { endpoint: `https://push.example.test/${uid}`, p256dh: "k", auth: "a" }));
  list = (await owner.query("select id from lists where family_id = $1 limit 1", [fam])).rows[0]?.id
    ?? (await owner.query("insert into lists(family_id,name) values ($1,'L') returning id", [fam])).rows[0].id;
  await owner.query("insert into tasks(family_id,list_id,title,assignee_id,due_at,created_by) values ($1,$2,'Milk',$3,'2026-07-01T20:00:00Z',$3)", [fam, list, D1]);
});
after(async () => { await owner?.query("update family_members set daily_summary_sent_on = null, daily_summary_enabled = true where family_id = $1", [fam]); await app?.end(); await owner?.end(); });

test("defaults: LA time zone, opted in; members edit only their own prefs", async () => {
  const s = (uid) => ({ userId: uid, familyId: fam });
  assert.deepEqual(await as(D2, (tx) => getSummaryPrefs({ tx, ...s(D2) })), { enabled: true, timeZone: "America/Los_Angeles" });
  await as(D2, (tx) => setSummaryPrefs({ tx, ...s(D2) }, { enabled: false, timeZone: "America/New_York" }));
  assert.deepEqual(await as(D2, (tx) => getSummaryPrefs({ tx, ...s(D2) })), { enabled: false, timeZone: "America/New_York" });
  await assert.rejects(as(D2, (tx) => setSummaryPrefs({ tx, ...s(D2) }, { enabled: true, timeZone: "Nope/Zone" })), /time zone/);
  await assert.rejects(as(D2, (tx) => tx.query("update family_members set daily_summary_sent_on = now() where user_id = '"+D2+"'")), /permission/);
  await as(D2, (tx) => setSummaryPrefs({ tx, ...s(D2) }, { enabled: true, timeZone: "America/Los_Angeles" }));
});

test("claim: only with no app.user_id; once per local day; skips opted-out and device-less members", async () => {
  assert.deepEqual(await as(D1, (tx) => claimDailySummaries(tx, PDT_9AM)), [], "signed-in callers can't claim");
  await as(D2, (tx) => setSummaryPrefs({ tx, userId: D2, familyId: fam }, { enabled: false, timeZone: "America/Los_Angeles" }));
  assert.deepEqual(await system((tx) => claimDailySummaries(tx, new Date("2026-07-01T15:00:00Z"))), [], "8 AM: not yet");
  const first = await system((tx) => claimDailySummaries(tx, PDT_9AM));
  assert.deepEqual(first.filter((c) => c.familyId === fam).map((c) => [c.userId, c.localDate]), [[D1, "2026-07-01"]]);
  assert.deepEqual((await system((tx) => claimDailySummaries(tx, PDT_10AM))).filter((c) => c.familyId === fam), [], "second cron same day");
  await as(D2, (tx) => setSummaryPrefs({ tx, userId: D2, familyId: fam }, { enabled: true, timeZone: "America/Los_Angeles" }));
});

test("run: sends the summary to the member's own devices, once", async () => {
  await owner.query("update family_members set daily_summary_sent_on = null where family_id = $1", [fam]);
  const calls = [];
  const deps = { vapid, sendEnabled: true, runAsSystem: system, runAs: as, sendOne: async (t, body) => { calls.push([t.userId, JSON.parse(body)]); } };
  const day = new Date("2026-07-02T16:10:00Z");
  await owner.query("update tasks set due_at = '2026-07-02T20:00:00Z' where family_id = $1", [fam]);
  const r = await runDailySummary(day, deps);
  const mine = calls.filter(([u]) => u.endsWith(R));
  assert.deepEqual(mine.map(([u]) => u), [D1], "ds2 has nothing due; ds3 has no device");
  assert.match(mine[0][1].title, /1 task due today/);
  assert.ok(r.claimed >= 2 && r.empty >= 1, JSON.stringify(r));
  calls.length = 0;
  await runDailySummary(new Date("2026-07-02T17:10:00Z"), deps);
  assert.equal(calls.filter(([u]) => u.endsWith(R)).length, 0, "idempotent");
});
