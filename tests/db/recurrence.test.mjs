// Recurrence (migration 0003): spawn-on-complete via the data layer, plus RLS/constraints on the new columns.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import pg from "pg";
import { withUser } from "../../src/db/with-user.ts";
import { getLists } from "../../src/lib/data/lists.ts";
import { createTask, getTask, setTaskDone, updateTask } from "../../src/lib/data/tasks.ts";
import { toLocalInputs } from "../../src/lib/task-color.ts";

const OWNER_URL = process.env.DATABASE_URL;
const APP_PW = "ci-only-" + randomBytes(6).toString("hex");
let owner, app, famR, famS, listR, listS;
const as = (uid, fn) => withUser(app, uid, fn);
const scoped = (userId, familyId, fn) => as(userId, (tx) => fn({ tx, userId, familyId }));
const count = async (fam) => (await owner.query("select count(*)::int n from tasks where family_id=$1", [fam])).rows[0].n;

before(async () => {
  owner = new pg.Client({ connectionString: OWNER_URL });
  await owner.connect();
  await owner.query(`alter role app_rw login password '${APP_PW}'`);
  for (const id of ["rex", "sue"]) await owner.query(`insert into "user"(id, name, email) values ($1, $1, $1 || '@example.test') on conflict do nothing`, [id]);
  const u = new URL(OWNER_URL); u.username = "app_rw"; u.password = APP_PW;
  app = new pg.Client({ connectionString: u.toString() });
  await app.connect();
  famR = await as("rex", async (tx) => (await tx.query("select app.create_family('R','Rex','#3b7bf6') id")).rows[0].id);
  famS = await as("sue", async (tx) => (await tx.query("select app.create_family('S','Sue','#22a565') id")).rows[0].id);
  listR = (await scoped("rex", famR, getLists))[0].id;
  listS = (await scoped("sue", famS, getLists))[0].id;
});
after(async () => { await app?.end(); await owner?.end(); });

test("completing a repeating task creates the next occurrence once", async () => {
  const id = await scoped("rex", famR, (s) => createTask(s, {
    title: "Trash", listId: listR, assignee: "rex", dueDate: "2099-03-06", dueTime: "20:00", important: "on",
    color: "#e5484d", notes: "curb", repeat: "weekly",
  }));
  const before = await count(famR);
  const nextId = await scoped("rex", famR, (s) => setTaskDone(s, id, true));
  assert.ok(nextId);
  assert.equal(await count(famR), before + 1);
  const [old, nxt] = await scoped("rex", famR, async (s) => [await getTask(s, id), await getTask(s, nextId)]);
  assert.equal(old.nextTaskId, nextId);
  assert.ok(old.completedAt);
  assert.equal(nxt.completedAt, null);
  assert.deepEqual(toLocalInputs(nxt.dueAt, "America/Los_Angeles"), { date: "2099-03-13", time: "20:00" }, "same wall-clock time across DST");
  assert.deepEqual([nxt.title, nxt.notes, nxt.assigneeId, nxt.color, nxt.important, nxt.listId], ["Trash", "curb", "rex", "#e5484d", true, listR]);
  assert.deepEqual(nxt.repeat, { unit: "week", every: 1 });

  // Re-completing (double tap) must not duplicate; reopen + complete again replaces the untouched
  // occurrence (TSK-029) instead of adding a second one.
  assert.equal(await scoped("rex", famR, (s) => setTaskDone(s, id, true)), null);
  await scoped("rex", famR, (s) => setTaskDone(s, id, false));
  assert.equal(await count(famR), before);
  const again = await scoped("rex", famR, (s) => setTaskDone(s, id, true));
  assert.ok(again && again !== nextId);
  assert.equal(await count(famR), before + 1);
});

test("non-repeating tasks and edits to repeat rules", async () => {
  const id = await scoped("rex", famR, (s) => createTask(s, { title: "Once", listId: listR, assignee: "together" }));
  const n = await count(famR);
  assert.equal(await scoped("rex", famR, (s) => setTaskDone(s, id, true)), null);
  assert.equal(await count(famR), n);
  await scoped("rex", famR, (s) => updateTask(s, id, { title: "Once", listId: listR, assignee: "together", repeat: "custom", repeatEvery: "3", repeatUnit: "day" }));
  assert.deepEqual((await scoped("rex", famR, (s) => getTask(s, id))).repeat, { unit: "day", every: 3 });
  await assert.rejects(scoped("rex", famR, (s) => updateTask(s, id, { title: "Once", listId: listR, assignee: "together", repeat: "custom", repeatEvery: "0", repeatUnit: "day" })), /1–99/);
});

test("cross-family: can't complete/spawn or edit repeat on another family's task", async () => {
  const idS = await scoped("sue", famS, (s) => createTask(s, { title: "S daily", listId: listS, assignee: "together", repeat: "daily" }));
  const n = await count(famS);
  await assert.rejects(scoped("rex", famR, (s) => setTaskDone(s, idS, true)), /Task not found/);
  await assert.rejects(scoped("rex", famS, (s) => setTaskDone(s, idS, true)), /Task not found/, "forged scope: RLS hides it");
  assert.equal(await count(famS), n);
  assert.equal((await owner.query("select completed_at from tasks where id=$1", [idS])).rows[0].completed_at, null);
  // Raw SQL as app_rw.
  assert.equal((await as("rex", (tx) => tx.query("update tasks set repeat_unit='day', repeat_every=5 where id=$1", [idS]))).rowCount, 0);
  const idR = await scoped("rex", famR, (s) => createTask(s, { title: "R", listId: listR, assignee: "together" }));
  await assert.rejects(as("rex", (tx) => tx.query("update tasks set next_task_id=$2 where id=$1", [idR, idS])), /tasks_next_task_fk/, "link must stay in-family");
  await assert.rejects(as("rex", (tx) => tx.query("update tasks set repeat_unit='year' where id=$1", [idR])), /tasks_repeat_unit_chk/);
  await assert.rejects(as("rex", (tx) => tx.query("update tasks set repeat_unit='weekday', repeat_every=2 where id=$1", [idR])), /tasks_repeat_every_chk/);
});
