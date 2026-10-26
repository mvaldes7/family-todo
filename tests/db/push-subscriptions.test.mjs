// push_subscriptions (migration 0008): own-row RLS, sender lookup via app.push_targets, gone-endpoint cleanup.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import pg from "pg";
import { withUser } from "../../src/db/with-user.ts";
import { deletePushSubscription, forgetPushEndpoint, getPushTargets, savePushSubscription } from "../../src/lib/data/push.ts";

const OWNER_URL = process.env.DATABASE_URL;
const APP_PW = "ci-only-" + randomBytes(6).toString("hex");
let owner, app, famP, famQ;
const as = (uid, fn) => withUser(app, uid, fn);
const scoped = (userId, familyId, fn) => as(userId, (tx) => fn({ tx, userId, familyId }));
const P1 = (fn) => scoped("pa1", famP, fn);
const P2 = (fn) => scoped("pa2", famP, fn);
const Q = (fn) => scoped("qu1", famQ, fn);
const sub = (n) => ({ endpoint: `https://push.example.test/${n}`, p256dh: "k" + n, auth: "a" + n, userAgent: "test" });
const own = (uid) => as(uid, async (tx) => (await tx.query("select endpoint from push_subscriptions order by endpoint")).rows.map((r) => r.endpoint));

before(async () => {
  owner = new pg.Client({ connectionString: OWNER_URL });
  await owner.connect();
  await owner.query(`alter role app_rw login password '${APP_PW}'`);
  for (const id of ["pa1", "pa2", "qu1"]) await owner.query(`insert into "user"(id, name, email) values ($1, $1, $1 || '@example.test') on conflict do nothing`, [id]);
  const u = new URL(OWNER_URL); u.username = "app_rw"; u.password = APP_PW;
  app = new pg.Client({ connectionString: u.toString() });
  await app.connect();
  famP = await as("pa1", async (tx) => (await tx.query("select app.create_family('P','Pa','#3b7bf6') id")).rows[0].id);
  famQ = await as("qu1", async (tx) => (await tx.query("select app.create_family('Q','Qu','#22a565') id")).rows[0].id);
  await owner.query("insert into family_members(family_id,user_id,display_name,color) values ($1,'pa2','Pa2','#ec4f9a')", [famP]);
  await P1((s) => savePushSubscription(s, sub("p1")));
  await P2((s) => savePushSubscription(s, sub("p2")));
  await Q((s) => savePushSubscription(s, sub("q1")));
});
after(async () => { await app?.end(); await owner?.end(); });

test("each user sees only their own subscriptions", async () => {
  assert.deepEqual(await own("pa1"), ["https://push.example.test/p1"]);
  assert.deepEqual(await own("pa2"), ["https://push.example.test/p2"]);
  assert.deepEqual(await own("qu1"), ["https://push.example.test/q1"]);
});

test("cannot insert a row for someone else or another family", async () => {
  await assert.rejects(as("pa1", (tx) => tx.query(
    "insert into push_subscriptions (user_id, family_id, endpoint, p256dh, auth) values ('pa2', $1, 'https://x.test/1', 'k', 'a')", [famP])), /row-level security/);
  await assert.rejects(as("pa1", (tx) => tx.query(
    "insert into push_subscriptions (user_id, family_id, endpoint, p256dh, auth) values ('pa1', $1, 'https://x.test/2', 'k', 'a')", [famQ])), /row-level security/);
  await assert.rejects(as("pa1", (tx) => tx.query("update push_subscriptions set auth = 'z'")), /permission denied/);
});

test("cannot delete someone else's row directly", async () => {
  const r = await as("pa1", (tx) => tx.query("delete from push_subscriptions where endpoint = 'https://push.example.test/p2'"));
  assert.equal(r.rowCount, 0);
  await P1((s) => deletePushSubscription(s, "https://push.example.test/p2"));
  assert.deepEqual(await own("pa2"), ["https://push.example.test/p2"]);
});

test("push_targets: same family only, never the caller", async () => {
  assert.deepEqual((await P1((s) => getPushTargets(s, ["pa1", "pa2", "qu1"]))).map((t) => t.userId), ["pa2"]);
  assert.deepEqual(await Q((s) => getPushTargets(s, ["pa1", "pa2"])), []);
  assert.deepEqual(await scoped("qu1", famP, (s) => getPushTargets(s, ["pa1", "pa2"])), [], "forged family scope");
});

test("forget_push_endpoint: same family only; re-subscribe on a shared device moves it", async () => {
  await Q((s) => forgetPushEndpoint(s, "https://push.example.test/p2"));
  assert.deepEqual(await own("pa2"), ["https://push.example.test/p2"], "other family can't delete");
  await P1((s) => savePushSubscription(s, sub("p2")));
  assert.deepEqual(await own("pa2"), []);
  assert.deepEqual(await own("pa1"), ["https://push.example.test/p1", "https://push.example.test/p2"]);
  await P2((s) => forgetPushEndpoint(s, "https://push.example.test/p1"));
  assert.deepEqual(await own("pa1"), ["https://push.example.test/p2"], "gone endpoint removed");
});

test("leaving the family removes the member's subscriptions", async () => {
  await P2((s) => savePushSubscription(s, sub("p2b")));
  await owner.query("delete from family_members where user_id = 'pa2'");
  assert.equal((await owner.query("select count(*)::int n from push_subscriptions where user_id = 'pa2'")).rows[0].n, 0);
});
