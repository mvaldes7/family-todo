// sendPush() end to end against the real DB (app_rw + RLS), with web-push mocked.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import pg from "pg";
import { withUser } from "../../src/db/with-user.ts";
import { savePushSubscription } from "../../src/lib/data/push.ts";
import { sendPush } from "../../src/lib/push/send.ts";

const OWNER_URL = process.env.DATABASE_URL;
const APP_PW = "ci-only-" + randomBytes(6).toString("hex");
const vapid = { publicKey: "pub", privateKey: "priv", subject: "mailto:t@example.test" };
const payload = { title: "T", body: "B", url: "/" };
let owner, app, fam;
const ep = (n) => `https://push.example.test/send-${n}`;
const as = (uid, fn) => withUser(app, uid, fn);
// runAs as the app uses it, recording the app.user_id each transaction actually ran under.
const seen = [];
const runAs = (uid, fn) => as(uid, async (tx) => {
  seen.push((await tx.query("select app.current_user_id() u")).rows[0].u);
  return fn(tx);
});

before(async () => {
  owner = new pg.Client({ connectionString: OWNER_URL });
  await owner.connect();
  await owner.query(`alter role app_rw login password '${APP_PW}'`);
  for (const id of ["sa1", "sa2", "sa3"]) await owner.query(`insert into "user"(id, name, email) values ($1, $1, $1 || '@example.test') on conflict do nothing`, [id]);
  const u = new URL(OWNER_URL); u.username = "app_rw"; u.password = APP_PW;
  app = new pg.Client({ connectionString: u.toString() });
  await app.connect();
  fam = await as("sa1", async (tx) => (await tx.query("select app.create_family('S','Sa','#3b7bf6') id")).rows[0].id);
  for (const id of ["sa2", "sa3"]) await owner.query("insert into family_members(family_id,user_id,display_name,color) values ($1,$2,$2,'#ec4f9a')", [fam, id]);
  for (const [uid, n] of [["sa1", "a"], ["sa2", "b"], ["sa3", "c"], ["sa3", "c2"]]) {
    await as(uid, (tx) => savePushSubscription({ tx, userId: uid, familyId: fam }, { endpoint: ep(n), p256dh: "k", auth: "a" }));
  }
});
after(async () => { await app?.end(); await owner?.end(); });

test("send: finds recipients' devices under the actor's app.user_id and excludes the actor", async () => {
  seen.length = 0;
  const calls = [];
  const r = await sendPush({ userId: "sa1", familyId: fam }, ["sa1", "sa2", "sa3"], payload, {
    vapid, runAs, sendOne: async (t, body, v) => { calls.push([t.userId, t.endpoint, JSON.parse(body).title, v.subject]); },
  });
  assert.deepEqual(seen, ["sa1"]);
  assert.deepEqual(calls.map((c) => c[1]).sort(), [ep("b"), ep("c"), ep("c2")]);
  assert.ok(calls.every((c) => c[0] !== "sa1" && c[2] === "T" && c[3] === vapid.subject));
  assert.deepEqual(r, { sent: 3, gone: 0 });
});

test("send: 410/404 endpoints are deleted, other failures are logged and kept", async () => {
  seen.length = 0;
  const logs = [];
  const err = (statusCode) => Object.assign(new Error("x"), { statusCode });
  const r = await sendPush({ userId: "sa2", familyId: fam }, ["sa1", "sa3"], payload, {
    vapid, runAs, log: (m) => logs.push(m),
    sendOne: async (t) => {
      if (t.endpoint === ep("c")) throw err(410);
      if (t.endpoint === ep("c2")) throw err(500);
    },
  });
  assert.deepEqual(r, { sent: 1, gone: 1 });
  assert.deepEqual(seen, ["sa2", "sa2"], "lookup and cleanup both run as the actor");
  assert.deepEqual(logs, ["push: send failed (status 500)"]);
  const left = (await owner.query("select endpoint from push_subscriptions where user_id = 'sa3' order by endpoint")).rows.map((x) => x.endpoint);
  assert.deepEqual(left, [ep("c2")]);
});

test("send: no VAPID config or only-self recipients sends nothing", async () => {
  let n = 0;
  const sendOne = async () => { n++; };
  assert.deepEqual(await sendPush({ userId: "sa1", familyId: fam }, ["sa2"], payload, { vapid: null, runAs, sendOne }), { sent: 0, gone: 0 });
  assert.deepEqual(await sendPush({ userId: "sa1", familyId: fam }, ["sa1"], payload, { vapid, runAs, sendOne }), { sent: 0, gone: 0 });
  assert.equal(n, 0);
});
