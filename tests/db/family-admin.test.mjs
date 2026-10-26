// Family management (migration 0006): owner-only rename/remove, self-only profile, isolation, removal revokes access.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import pg from "pg";
import { withUser } from "../../src/db/with-user.ts";
import { getMembership, listMembers } from "../../src/lib/family.ts";
import { getLists } from "../../src/lib/data/lists.ts";
import { createTask, getTask, getTasks } from "../../src/lib/data/tasks.ts";
import { removeMember, renameFamily, updateMyProfile } from "../../src/lib/data/family-admin.ts";

const OWNER_URL = process.env.DATABASE_URL;
const APP_PW = "ci-only-" + randomBytes(6).toString("hex");
let owner, app, famO, famX, taskP;
const as = (uid, fn) => withUser(app, uid, fn);
const scoped = (userId, familyId, fn) => as(userId, (tx) => fn({ tx, userId, familyId }));
const O = (fn) => scoped("oli", famO, fn);   // owner
const P = (fn) => scoped("pat", famO, fn);   // member
const raw = (uid, sql, args = []) => as(uid, (tx) => tx.query(sql, args));

before(async () => {
  owner = new pg.Client({ connectionString: OWNER_URL });
  await owner.connect();
  await owner.query(`alter role app_rw login password '${APP_PW}'`);
  for (const id of ["oli", "pat", "quin", "xan"]) await owner.query(`insert into "user"(id, name, email) values ($1, $1, $1 || '@example.test') on conflict do nothing`, [id]);
  const u = new URL(OWNER_URL); u.username = "app_rw"; u.password = APP_PW;
  app = new pg.Client({ connectionString: u.toString() });
  await app.connect();
  famO = await as("oli", async (tx) => (await tx.query("select app.create_family('Olis','Oli','#3b7bf6') id")).rows[0].id);
  famX = await as("xan", async (tx) => (await tx.query("select app.create_family('Xans','Xan','#22a565') id")).rows[0].id);
  await owner.query("insert into family_members(family_id,user_id,display_name,color) values ($1,'pat','Pat','#ec4f9a'), ($1,'quin','Quin','#f5a524')", [famO]);
  const list = (await O(getLists))[0].id;
  taskP = await O((s) => createTask(s, { title: "Pat's chore", listId: list, assignee: "pat" }));
});
after(async () => { await app?.end(); await owner?.end(); });

test("rename: owner only, 1-60 chars, other families untouched", async () => {
  assert.equal(await O((s) => renameFamily(s, "  The   Olis  ")), "The Olis");
  assert.equal((await as("pat", getMembership)).familyName, "The Olis");
  await assert.rejects(P((s) => renameFamily(s, "Pat's family")), /Only the family owner/);
  assert.equal((await raw("pat", "update families set name='hacked' where id=$1", [famO])).rowCount, 0, "RLS: member can't rename");
  await assert.rejects(O((s) => renameFamily(s, "")), /1-60/);
  await assert.rejects(O((s) => renameFamily(s, "x".repeat(61))), /1-60/);
  assert.equal(await O((s) => renameFamily(s, "y".repeat(60))), "y".repeat(60));
  // Forged scope / raw SQL against another family.
  await assert.rejects(scoped("oli", famX, (s) => renameFamily(s, "pwned")), /Only the family owner/);
  assert.equal((await raw("oli", "update families set name='pwned' where id=$1", [famX])).rowCount, 0);
  assert.equal((await owner.query("select name from families where id=$1", [famX])).rows[0].name, "Xans");
  await O((s) => renameFamily(s, "The Olis"));
});

test("profile: everyone edits only their own name and color, validated", async () => {
  await P((s) => updateMyProfile(s, { displayName: " Patty ", color: "#7B61FF" }));
  const pat = (await as("oli", listMembers)).find((m) => m.userId === "pat");
  assert.deepEqual([pat.displayName, pat.color], ["Patty", "#7b61ff"]);
  await assert.rejects(P((s) => updateMyProfile(s, { displayName: "x".repeat(41), color: "#7b61ff" })), /1-40/);
  await assert.rejects(P((s) => updateMyProfile(s, { displayName: "Pat", color: "red" })), /Pick a color/);
  await assert.rejects(P((s) => updateMyProfile(s, { displayName: "Pat", color: "#12345" })), /Pick a color/);
  // Nobody (not even the owner) can edit someone else's row, in-family or cross-family.
  assert.equal((await raw("oli", "update family_members set display_name='Owned', color='#000000' where user_id='pat'")).rowCount, 0);
  assert.equal((await raw("pat", "update family_members set display_name='Boss' where user_id='oli'")).rowCount, 0);
  assert.equal((await raw("pat", "update family_members set display_name='X' where user_id='xan'")).rowCount, 0);
  await assert.rejects(raw("pat", "update family_members set role='owner' where user_id='pat'"), /permission denied/);
  // A forged familyId can't reach another family's row either: it only ever targets s.userId.
  await assert.rejects(scoped("pat", famX, (s) => updateMyProfile(s, { displayName: "Sneaky", color: "#3b7bf6" })), /Join or create/);
  assert.equal((await owner.query("select display_name from family_members where user_id='xan'")).rows[0].display_name, "Xan");
  assert.equal((await owner.query("select display_name from family_members where user_id='oli'")).rows[0].display_name, "Oli");
});

test("remove: non-owner can't; owner can't remove themselves; cross-family blocked", async () => {
  await assert.rejects(P((s) => removeMember(s, "quin")), /Only the family owner/);
  await assert.rejects(P((s) => removeMember(s, "oli")), /Only the family owner/);
  assert.equal((await raw("pat", "delete from family_members where user_id='quin'")).rowCount, 0, "RLS: member can't delete");
  await assert.rejects(O((s) => removeMember(s, "oli")), /can't remove yourself/);
  assert.equal((await raw("oli", "delete from family_members where user_id='oli'")).rowCount, 0, "RLS: owner can't delete self");
  await assert.rejects(O((s) => removeMember(s, "xan")), /Member not found/);
  await assert.rejects(scoped("oli", famX, (s) => removeMember(s, "xan")), /Only the family owner/);
  assert.equal((await raw("oli", "delete from family_members where user_id='xan'")).rowCount, 0);
  assert.equal((await raw("xan", "delete from family_members where user_id='pat'")).rowCount, 0);
  await assert.rejects(O((s) => removeMember(s, 42)), /Member not found/);
  assert.equal((await owner.query("select count(*)::int n from family_members where user_id in ('oli','pat','quin','xan')")).rows[0].n, 4);
});

test("removed member: tasks become Together, access ends immediately", async () => {
  assert.equal((await O((s) => getTask(s, taskP))).assigneeId, "pat");
  await O((s) => removeMember(s, "pat"));
  assert.equal((await O((s) => getTask(s, taskP))).assigneeId, null);
  assert.deepEqual((await as("oli", listMembers)).map((m) => m.userId).sort(), ["oli", "quin"]);
  // Pat: no membership, and RLS hides every family row even with a forged scope.
  assert.equal(await as("pat", getMembership), null);
  assert.deepEqual(await P(getTasks), []);
  assert.deepEqual(await P(getLists), []);
  for (const t of ["families", "family_members", "lists", "tasks", "invites", "activity_events"])
    assert.equal((await raw("pat", `select 1 from ${t}`)).rowCount, 0, t);
  await assert.rejects(raw("pat", "insert into lists(family_id,name,emoji,sort) values ($1,'x','x',9)", [famO]), /row-level security/);
  assert.equal((await owner.query("select count(*)::int n from \"user\" where id='pat'")).rows[0].n, 1, "user account kept");
  await assert.rejects(O((s) => removeMember(s, "pat")), /Member not found/);
});
