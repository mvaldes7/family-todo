// Priority matrix flags (migration 0007): is_urgent + important under RLS; legacy inserts; isolation; forged scope.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import pg from "pg";
import { withUser } from "../../src/db/with-user.ts";
import { getLists } from "../../src/lib/data/lists.ts";
import { createTask, getOpenTasks, getTask, setTaskDone, updateTask } from "../../src/lib/data/tasks.ts";
import { placeTasks } from "../../src/lib/matrix.ts";

const OWNER_URL = process.env.DATABASE_URL;
const APP_PW = "ci-only-" + randomBytes(6).toString("hex");
let owner, app, famX, famY, homeX, homeY;

before(async () => {
  owner = new pg.Client({ connectionString: OWNER_URL });
  await owner.connect();
  await owner.query(`alter role app_rw login password '${APP_PW}'`);
  for (const id of ["mxa", "mxb", "mxc"]) {
    await owner.query(`insert into "user"(id, name, email) values ($1, $1, $1 || '@example.test') on conflict do nothing`, [id]);
  }
  const u = new URL(OWNER_URL); u.username = "app_rw"; u.password = APP_PW;
  app = new pg.Client({ connectionString: u.toString() });
  await app.connect();
  famX = await as("mxa", async (tx) => (await tx.query("select app.create_family('X','Ann','#3b7bf6') id")).rows[0].id);
  famY = await as("mxc", async (tx) => (await tx.query("select app.create_family('Y','Cy','#22a565') id")).rows[0].id);
  await owner.query("insert into family_members(family_id,user_id,display_name,color) values ($1,'mxb','Bo','#ec4f9a')", [famX]);
  homeX = (await scoped("mxa", famX, getLists))[0].id;
  homeY = (await scoped("mxc", famY, getLists))[0].id;
});
after(async () => { await app?.end(); await owner?.end(); });

const as = (uid, fn) => withUser(app, uid, fn);
const scoped = (userId, familyId, fn) => as(userId, (tx) => fn({ tx, userId, familyId }));
const base = { listId: null, dueDate: "", dueTime: "", notes: "", color: "" };

test("schema: is_urgent boolean NOT NULL DEFAULT false; app_rw has column INSERT/UPDATE on it", async () => {
  const { rows } = await owner.query(
    "select data_type, is_nullable, column_default from information_schema.columns where table_name='tasks' and column_name='is_urgent'");
  assert.deepEqual(rows, [{ data_type: "boolean", is_nullable: "NO", column_default: "false" }]);
  for (const p of ["INSERT", "UPDATE"]) {
    const r = await owner.query("select has_column_privilege('app_rw','public.tasks','is_urgent',$1) ok", [p]);
    assert.equal(r.rows[0].ok, true, p);
  }
});

test("legacy insert without the new column (current prod code path) still works -> false", async () => {
  const { rows } = await as("mxa", (tx) => tx.query(
    "insert into tasks(family_id,list_id,title,created_by,important) values ($1,$2,'legacy','mxa',true) returning is_urgent", [famX, homeX]));
  assert.equal(rows[0].is_urgent, false);
});

test("flags set on create and edit via the data layer; matrix placement; repeat carries flags", async () => {
  const id = await scoped("mxa", famX, (s) => createTask(s, { ...base, title: "Both", listId: homeX, assignee: "mxa", important: "on", urgent: "on" }));
  let t = await scoped("mxa", famX, (s) => getTask(s, id));
  assert.deepEqual([t.important, t.isUrgent], [true, true]);
  await scoped("mxb", famX, (s) => updateTask(s, id, { ...base, title: "Both", listId: homeX, assignee: "mxa", important: null, urgent: "on" }));
  t = await scoped("mxa", famX, (s) => getTask(s, id));
  assert.deepEqual([t.important, t.isUrgent], [false, true]);
  const open = await scoped("mxa", famX, getOpenTasks);
  assert.ok(placeTasks(open, "mxa").delegate.some((x) => x.id === id));
  assert.ok(!placeTasks(open, "mxb").delegate.some((x) => x.id === id), "not in another member's matrix");

  const r = await scoped("mxa", famX, (s) => createTask(s, { ...base, title: "Weekly", listId: homeX, assignee: "together", urgent: "on", important: "on", repeat: "weekly", dueDate: "2026-10-27" }));
  const next = await scoped("mxa", famX, (s) => setTaskDone(s, r, true));
  t = await scoped("mxa", famX, (s) => getTask(s, next));
  assert.deepEqual([t.important, t.isUrgent], [true, true]);
  const after = await scoped("mxa", famX, getOpenTasks);
  assert.ok(!after.some((x) => x.id === r), "done tasks leave the matrix");
});

test("cross-family isolation: raw SQL as app_rw can't read or flip another family's flags", async () => {
  const yId = (await owner.query("insert into tasks(family_id,list_id,title,created_by) values ($1,$2,'Y secret','mxc') returning id", [famY, homeY])).rows[0].id;
  assert.equal((await as("mxa", (tx) => tx.query("select 1 from tasks where id=$1", [yId]))).rowCount, 0);
  assert.equal((await as("mxa", (tx) => tx.query("update tasks set is_urgent=true, important=true where id=$1", [yId]))).rowCount, 0);
  await assert.rejects(as("mxa", (tx) => tx.query(
    "insert into tasks(family_id,list_id,title,created_by,is_urgent) values ($1,$2,'x','mxa',true)", [famY, homeY])), /row-level security/);
  const { rows } = await owner.query("select is_urgent, important from tasks where id=$1", [yId]);
  assert.deepEqual(rows[0], { is_urgent: false, important: false });
});

test("forged scope: a familyId the user isn't in sees nothing and changes nothing", async () => {
  const yId = (await owner.query("insert into tasks(family_id,list_id,title,created_by) values ($1,$2,'Y two','mxc') returning id", [famY, homeY])).rows[0].id;
  assert.deepEqual(await scoped("mxa", famY, getOpenTasks), []);
  assert.equal(await scoped("mxa", famY, (s) => getTask(s, yId)), null);
  await assert.rejects(scoped("mxa", famY, (s) => updateTask(s, yId, { ...base, title: "pwn", listId: homeY, assignee: "together", urgent: "on", important: "on" })));
  await assert.rejects(scoped("mxa", famY, (s) => createTask(s, { ...base, title: "pwn", listId: homeY, assignee: "together", urgent: "on" })));
  // Own family scope, foreign task id: not found, untouched.
  await assert.rejects(scoped("mxa", famX, (s) => updateTask(s, yId, { ...base, title: "pwn", listId: homeX, assignee: "together", urgent: "on" })), /Task not found/);
  const { rows } = await owner.query("select title, is_urgent from tasks where id=$1", [yId]);
  assert.deepEqual(rows[0], { title: "Y two", is_urgent: false });
});
