// Repeat chosen at creation is saved by the same createTask call, scoped to the family.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import pg from "pg";
import { withUser } from "../../src/db/with-user.ts";
import { getLists } from "../../src/lib/data/lists.ts";
import { createTask, getTask, setTaskDone } from "../../src/lib/data/tasks.ts";

const OWNER_URL = process.env.DATABASE_URL;
const APP_PW = "ci-only-" + randomBytes(6).toString("hex");
let owner, app, famR, famS, listR, listS;
const as = (uid, fn) => withUser(app, uid, fn);
const scoped = (userId, familyId, fn) => as(userId, (tx) => fn({ tx, userId, familyId }));
const R = (fn) => scoped("rhea", famR, fn);

before(async () => {
  owner = new pg.Client({ connectionString: OWNER_URL });
  await owner.connect();
  await owner.query(`alter role app_rw login password '${APP_PW}'`);
  for (const id of ["rhea", "sol"]) await owner.query(`insert into "user"(id, name, email) values ($1, $1, $1 || '@example.test') on conflict do nothing`, [id]);
  const u = new URL(OWNER_URL); u.username = "app_rw"; u.password = APP_PW;
  app = new pg.Client({ connectionString: u.toString() });
  await app.connect();
  famR = await as("rhea", async (tx) => (await tx.query("select app.create_family('R','Rhea','#3b7bf6') id")).rows[0].id);
  famS = await as("sol", async (tx) => (await tx.query("select app.create_family('S','Sol','#22a565') id")).rows[0].id);
  listR = (await R(getLists))[0].id;
  listS = (await scoped("sol", famS, getLists))[0].id;
});
after(async () => { await app?.end(); await owner?.end(); });

test("preset and custom repeats are saved on create; default is no repeat", async () => {
  const weekly = await R((s) => createTask(s, { title: "Bins", listId: listR, assignee: "together", dueDate: "2026-10-27", repeat: "weekly" }));
  assert.deepEqual((await R((s) => getTask(s, weekly))).repeat, { unit: "week", every: 1 });
  const custom = await R((s) => createTask(s, { title: "Filter", listId: listR, assignee: "together", repeat: "custom", repeatEvery: "3", repeatUnit: "month" }));
  assert.deepEqual((await R((s) => getTask(s, custom))).repeat, { unit: "month", every: 3 }, "no due date needed (same as detail)");
  const plain = await R((s) => createTask(s, { title: "Once", listId: listR, assignee: "together" }));
  assert.equal((await R((s) => getTask(s, plain))).repeat, null);
  const row = (await owner.query("select family_id, repeat_unit, repeat_every from tasks where id=$1", [weekly])).rows[0];
  assert.deepEqual(row, { family_id: famR, repeat_unit: "week", repeat_every: 1 });
  // Completing it spawns the next occurrence, as for repeats set in detail.
  const next = await R((s) => setTaskDone(s, weekly, true));
  assert.ok(next);
});

test("invalid repeats are rejected and nothing is inserted", async () => {
  const before = (await owner.query("select count(*)::int n from tasks where family_id=$1", [famR])).rows[0].n;
  await assert.rejects(R((s) => createTask(s, { title: "x", listId: listR, assignee: "together", repeat: "hourly" })), /Repeat option is invalid/);
  await assert.rejects(R((s) => createTask(s, { title: "x", listId: listR, assignee: "together", repeat: "custom", repeatEvery: "0", repeatUnit: "day" })), /1–99/);
  await assert.rejects(R((s) => createTask(s, { title: "x", listId: listR, assignee: "together", repeat: "custom", repeatEvery: "2", repeatUnit: "year" })), /Pick days/);
  assert.equal((await owner.query("select count(*)::int n from tasks where family_id=$1", [famR])).rows[0].n, before);
});

test("scoped to the family: can't create a repeating task in another family's list or via a forged scope", async () => {
  await assert.rejects(R((s) => createTask(s, { title: "x", listId: listS, assignee: "together", repeat: "daily" })), /Pick a list/);
  await assert.rejects(scoped("rhea", famS, (s) => createTask(s, { title: "x", listId: listS, assignee: "together", repeat: "daily" })), /Pick a list|row-level security/);
  assert.equal((await owner.query("select count(*)::int n from tasks where family_id=$1", [famS])).rows[0].n, 0);
});
