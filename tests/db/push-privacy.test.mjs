// push_subscriptions.hide_details (migration 0009): column-only UPDATE grant, own-row RLS, redacted sends.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import pg from "pg";
import { withUser } from "../../src/db/with-user.ts";
import { getPushHideDetails, savePushSubscription, setPushHideDetails } from "../../src/lib/data/push.ts";
import { sendPush } from "../../src/lib/push/send.ts";

const OWNER_URL = process.env.DATABASE_URL;
const APP_PW = "ci-only-" + randomBytes(6).toString("hex");
let owner, app, fam, famX;
const ep = (n) => `https://push.example.test/hide-${n}`;
const as = (uid, fn) => withUser(app, uid, fn);
const S = (uid, f = fam) => (fn) => as(uid, (tx) => fn({ tx, userId: uid, familyId: f }));
const hideOf = async (n) => (await owner.query("select hide_details h from push_subscriptions where endpoint = $1", [ep(n)])).rows[0].h;

before(async () => {
  owner = new pg.Client({ connectionString: OWNER_URL });
  await owner.connect();
  await owner.query(`alter role app_rw login password '${APP_PW}'`);
  for (const id of ["hd1", "hd2", "hdx"]) await owner.query(`insert into "user"(id, name, email) values ($1, $1, $1 || '@example.test') on conflict do nothing`, [id]);
  const u = new URL(OWNER_URL); u.username = "app_rw"; u.password = APP_PW;
  app = new pg.Client({ connectionString: u.toString() });
  await app.connect();
  fam = await as("hd1", async (tx) => (await tx.query("select app.create_family('H','H1','#3b7bf6') id")).rows[0].id);
  famX = await as("hdx", async (tx) => (await tx.query("select app.create_family('X','X1','#22a565') id")).rows[0].id);
  await owner.query("insert into family_members(family_id,user_id,display_name,color) values ($1,'hd2','H2','#ec4f9a')", [fam]);
  await S("hd1")((s) => savePushSubscription(s, { endpoint: ep("1"), p256dh: "k", auth: "a" }));
  await S("hd2")((s) => savePushSubscription(s, { endpoint: ep("2"), p256dh: "k", auth: "a" }));
  await S("hdx", famX)((s) => savePushSubscription(s, { endpoint: ep("x"), p256dh: "k", auth: "a" }));
});
after(async () => { await app?.end(); await owner?.end(); });

test("hide_details defaults off and the owner can toggle it on their own device", async () => {
  assert.equal(await S("hd1")((s) => getPushHideDetails(s, ep("1"))), false);
  await S("hd1")((s) => setPushHideDetails(s, ep("1"), true));
  assert.equal(await hideOf("1"), true);
  assert.equal(await S("hd1")((s) => getPushHideDetails(s, ep("1"))), true);
  await S("hd1")((s) => setPushHideDetails(s, ep("1"), false));
  assert.equal(await hideOf("1"), false);
});

test("RLS: can't read or change another user's setting (same family or not)", async () => {
  assert.equal(await S("hd1")((s) => getPushHideDetails(s, ep("2"))), null);
  await assert.rejects(S("hd1")((s) => setPushHideDetails(s, ep("2"), true)), /Turn on notifications/);
  const r = await as("hd1", (tx) => tx.query("update push_subscriptions set hide_details = true where endpoint in ($1, $2)", [ep("2"), ep("x")]));
  assert.equal(r.rowCount, 0);
  assert.equal(await hideOf("2"), false);
  assert.equal(await hideOf("x"), false);
  await assert.rejects(as("hd1", (tx) => tx.query("update push_subscriptions set user_id = 'hd1' where endpoint = $1", [ep("1")])), /permission denied/);
});

test("column grant: app_rw may UPDATE only hide_details", async () => {
  for (const col of ["endpoint", "p256dh", "auth", "user_agent", "user_id", "family_id", "created_at"]) {
    await assert.rejects(as("hd1", (tx) => tx.query(`update push_subscriptions set ${col} = ${col} where endpoint = $1`, [ep("1")])), /permission denied/, col);
  }
  const { rows } = await owner.query(
    "select column_name from information_schema.column_privileges where table_name = 'push_subscriptions' and grantee = 'app_rw' and privilege_type = 'UPDATE'");
  assert.deepEqual(rows.map((r) => r.column_name), ["hide_details"]);
});

test("send: devices with hide_details get the redacted payload, others the full one", async () => {
  await S("hd2")((s) => setPushHideDetails(s, ep("2"), true));
  const got = [];
  await sendPush({ userId: "hd1", familyId: fam }, ["hd2"], { title: "Mike assigned you a task", body: "Secret gift", url: "/tasks/t9" }, {
    vapid: { publicKey: "p", privateKey: "q", subject: "mailto:t@example.test" },
    runAs: (uid, fn) => as(uid, fn), sendOne: async (t, body) => { got.push([t.endpoint, JSON.parse(body)]); },
  });
  assert.deepEqual(got, [[ep("2"), { title: "Family To-Do", body: "You have a new update", url: "/tasks/t9" }]]);
  await S("hd2")((s) => setPushHideDetails(s, ep("2"), false));
  got.length = 0;
  await sendPush({ userId: "hd1", familyId: fam }, ["hd2"], { title: "T", body: "Secret gift", url: "/tasks/t9" }, {
    vapid: { publicKey: "p", privateKey: "q", subject: "mailto:t@example.test" },
    runAs: (uid, fn) => as(uid, fn), sendOne: async (t, body) => { got.push(JSON.parse(body).body); },
  });
  assert.deepEqual(got, ["Secret gift"]);
});
