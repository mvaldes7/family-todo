// Runs after `drizzle-kit migrate` on the throwaway CI Postgres (DATABASE_URL = superuser/owner).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import pg from "pg";
import { withUser, assertRestrictedRole, OwnerConnectionError } from "../../src/db/with-user.ts";

const OWNER_URL = process.env.DATABASE_URL;
const APP_PW = "ci-only-" + randomBytes(6).toString("hex");
let owner, app;
const hash = (t) => createHash("sha256").update(t).digest("hex");

before(async () => {
  owner = new pg.Client({ connectionString: OWNER_URL });
  await owner.connect();
  // CI only: give app_rw a login. In Neon this is done out-of-band.
  await owner.query(`alter role app_rw login password '${APP_PW}'`);
  for (const id of ["mike", "emma", "eve", "stranger"]) {
    await owner.query(`insert into "user"(id, name, email) values ($1, $1, $1 || '@example.test') on conflict do nothing`, [id]);
  }
  const u = new URL(OWNER_URL);
  u.username = "app_rw";
  u.password = APP_PW;
  app = new pg.Client({ connectionString: u.toString() });
  await app.connect();
});
after(async () => { await app?.end(); await owner?.end(); });

const as = (uid, fn) => withUser(app, uid, fn);
const one = async (tx, sql, p) => (await tx.query(sql, p)).rows;

let famA, famB;

test("app_rw passes the restricted-role guard", async () => {
  await assertRestrictedRole(app);
});

test("guard fails if the app connects as the owner role", async () => {
  await assert.rejects(assertRestrictedRole(owner), OwnerConnectionError);
});

test("app_rw cannot bypass RLS or insert members directly", async () => {
  const [r] = await one(app, "select rolbypassrls, rolsuper from pg_roles where rolname = current_user");
  assert.equal(r.rolbypassrls, false);
  assert.equal(r.rolsuper, false);
  await assert.rejects(app.query("set row_security = off; select 1 from families"), /row-level security|query would be affected/i);
  await app.query("rollback").catch(() => {});
  await assert.rejects(as("eve", (tx) => tx.query("insert into family_members(family_id,user_id,display_name,color) values (gen_random_uuid(),'eve','E','#000000')")), /permission denied/);
});

test("create_family makes caller owner; families are isolated", async () => {
  famA = await as("mike", async (tx) => (await one(tx, "select app.create_family('Valdes','Mike','#3b7bf6') id"))[0].id);
  famB = await as("eve", async (tx) => (await one(tx, "select app.create_family('Other','Eve','#22a565') id"))[0].id);
  const mikeSees = await as("mike", (tx) => one(tx, "select id from families"));
  assert.deepEqual(mikeSees.map((r) => r.id), [famA]);
  const eveSees = await as("eve", (tx) => one(tx, "select id from families"));
  assert.deepEqual(eveSees.map((r) => r.id), [famB]);
  const eveMembers = await as("eve", (tx) => one(tx, "select user_id from family_members"));
  assert.deepEqual(eveMembers.map((r) => r.user_id), ["eve"]);
  const strangerSees = await as("stranger", (tx) => one(tx, "select * from families"));
  assert.equal(strangerSees.length, 0);
  // No user id set at all => nothing visible.
  const anon = await one(app, "select * from family_members");
  assert.equal(anon.length, 0);
});

test("cross-family writes are blocked", async () => {
  const upd = await as("eve", (tx) => tx.query("update families set name = 'pwned' where id = $1", [famA]));
  assert.equal(upd.rowCount, 0);
  const updM = await as("eve", (tx) => tx.query("update family_members set color = '#000000' where family_id = $1", [famA]));
  assert.equal(updM.rowCount, 0);
  await assert.rejects(
    as("eve", (tx) => tx.query("insert into invites(family_id, token_hash, created_by) values ($1, 'x', 'eve')", [famA])),
    /row-level security/,
  );
});

test("invite link: single use, joins the family, then can't be reused", async () => {
  const token = randomBytes(24).toString("base64url");
  await as("mike", (tx) => tx.query("insert into invites(family_id, token_hash, created_by) values ($1, $2, 'mike')", [famA, hash(token)]));
  const [inv] = await one(owner, "select expires_at - created_at as ttl from invites where token_hash = $1", [hash(token)]);
  assert.equal(inv.ttl.days, 7);
  const joined = await as("emma", async (tx) => (await one(tx, "select app.accept_invite($1, 'Emma', '#ec4f9a') id", [token]))[0].id);
  assert.equal(joined, famA);
  const emmaSees = await as("emma", (tx) => one(tx, "select user_id from family_members order by user_id"));
  assert.deepEqual(emmaSees.map((r) => r.user_id), ["emma", "mike"]);
  await assert.rejects(as("stranger", (tx) => tx.query("select app.accept_invite($1, 'S', '#111111')", [token])), /invalid, used, or expired/);
  await assert.rejects(as("stranger", (tx) => tx.query("select app.accept_invite('nope', 'S', '#111111')")), /invalid, used, or expired/);
});

test("expired invites are rejected", async () => {
  const token = randomBytes(24).toString("base64url");
  await owner.query("insert into invites(family_id, token_hash, created_by, expires_at) values ($1, $2, 'mike', now() - interval '1 minute')", [famA, hash(token)]);
  await assert.rejects(as("stranger", (tx) => tx.query("select app.accept_invite($1, 'S', '#111111')", [token])), /invalid, used, or expired/);
});

test("members can only edit their own member row", async () => {
  const r = await as("emma", (tx) => tx.query("update family_members set color = '#000000' where user_id = 'mike'"));
  assert.equal(r.rowCount, 0);
  const ok = await as("emma", (tx) => tx.query("update family_members set display_name = 'Em' where user_id = 'emma'"));
  assert.equal(ok.rowCount, 1);
});
