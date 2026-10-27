// Lists/tasks: RLS cross-family isolation (raw SQL as app_rw) and data-layer scoping (src/lib/data).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import pg from "pg";
import { withUser } from "../../src/db/with-user.ts";
import { createList, deleteList, getList, getLists, updateList } from "../../src/lib/data/lists.ts";
import { createTask, getTasks, setTaskDone } from "../../src/lib/data/tasks.ts";
import { ValidationError } from "../../src/lib/validate.ts";

const OWNER_URL = process.env.DATABASE_URL;
const APP_PW = "ci-only-" + randomBytes(6).toString("hex");
let owner, app, famA, famB, homeA, homeB;

before(async () => {
  owner = new pg.Client({ connectionString: OWNER_URL });
  await owner.connect();
  await owner.query(`alter role app_rw login password '${APP_PW}'`);
  for (const id of ["ana", "ben", "cat", "nobody"]) {
    await owner.query(`insert into "user"(id, name, email) values ($1, $1, $1 || '@example.test') on conflict do nothing`, [id]);
  }
  const u = new URL(OWNER_URL);
  u.username = "app_rw";
  u.password = APP_PW;
  app = new pg.Client({ connectionString: u.toString() });
  await app.connect();
  famA = await as("ana", async (tx) => (await tx.query("select app.create_family('A','Ana','#3b7bf6') id")).rows[0].id);
  famB = await as("cat", async (tx) => (await tx.query("select app.create_family('B','Cat','#22a565') id")).rows[0].id);
  await owner.query("insert into family_members(family_id,user_id,display_name,color) values ($1,'ben','Ben','#ec4f9a')", [famA]);
});
after(async () => { await app?.end(); await owner?.end(); });

const as = (uid, fn) => withUser(app, uid, fn);
// Scope as src/lib/server/data.ts builds it; tests also forge wrong familyIds on purpose.
const scoped = (userId, familyId, fn) => as(userId, (tx) => fn({ tx, userId, familyId }));

test("create_family seeds one 🏠 Home list", async () => {
  const a = await scoped("ana", famA, getLists);
  assert.deepEqual(a.map((l) => [l.emoji, l.name]), [["🏠", "Home"]]);
  homeA = a[0].id;
  homeB = (await scoped("cat", famB, getLists))[0].id;
});

test("RLS: lists and tasks are invisible and immutable across families", async () => {
  await owner.query("insert into tasks(family_id,list_id,title,created_by) values ($1,$2,'secret B','cat')", [famB, homeB]);
  const seen = await as("ana", async (tx) => ({
    lists: (await tx.query("select family_id from lists")).rows,
    tasks: (await tx.query("select title from tasks")).rows,
  }));
  assert.ok(seen.lists.every((r) => r.family_id === famA));
  assert.ok(!seen.tasks.some((r) => r.title === "secret B"));
  const anon = await app.query("select count(*)::int n from tasks");
  assert.equal(anon.rows[0].n, 0);

  assert.equal((await as("ana", (tx) => tx.query("update lists set name='pwned' where id=$1", [homeB]))).rowCount, 0);
  assert.equal((await as("ana", (tx) => tx.query("update tasks set title='pwned' where family_id=$1", [famB]))).rowCount, 0);
  assert.equal((await as("ana", (tx) => tx.query("delete from tasks where family_id=$1", [famB]))).rowCount, 0);
  assert.equal((await as("ana", (tx) => tx.query("delete from lists where id=$1", [homeB]))).rowCount, 0);
  await assert.rejects(as("ana", (tx) => tx.query("insert into lists(family_id,name) values ($1,'x')", [famB])), /row-level security/);
  await assert.rejects(
    as("ana", (tx) => tx.query("insert into tasks(family_id,list_id,title,created_by) values ($1,$2,'x','ana')", [famB, homeB])),
    /row-level security/,
  );
  const [{ title }] = (await owner.query("select title from tasks where family_id=$1", [famB])).rows;
  assert.equal(title, "secret B");
});

test("RLS/FKs: can't point a task at another family's list or member, or forge creator/completer", async () => {
  // Own family, but list from family B -> composite FK violation.
  await assert.rejects(as("ana", (tx) => tx.query("insert into tasks(family_id,list_id,title,created_by) values ($1,$2,'x','ana')", [famA, homeB])), /tasks_list_fk/);
  await assert.rejects(
    as("ana", (tx) => tx.query("insert into tasks(family_id,list_id,title,created_by,assignee_id) values ($1,$2,'x','ana','cat')", [famA, homeA])),
    /tasks_assignee_fk/,
  );
  await assert.rejects(as("ana", (tx) => tx.query("insert into tasks(family_id,list_id,title,created_by) values ($1,$2,'x','ben')", [famA, homeA])), /row-level security/);
  const id = (await as("ana", (tx) => tx.query("insert into tasks(family_id,list_id,title,created_by) values ($1,$2,'t','ana') returning id", [famA, homeA]))).rows[0].id;
  await assert.rejects(as("ana", (tx) => tx.query("update tasks set completed_at=now(), completed_by='ben' where id=$1", [id])), /row-level security/);
  await assert.rejects(as("ana", (tx) => tx.query("update tasks set family_id=$2 where id=$1", [id, famB])), /permission denied/);
  await assert.rejects(as("ana", (tx) => tx.query("update tasks set created_by='ben' where id=$1", [id])), /permission denied/);
});

test("data layer: editing a list persists a new emoji with the name (app_rw UPDATE (name, emoji))", async () => {
  const id = await scoped("ana", famA, (s) => createList(s, { name: "Chores", emoji: "🧹" }));
  await scoped("ben", famA, (s) => updateList(s, id, { name: "House chores", emoji: "🏡" }));
  const l = (await scoped("ana", famA, (s) => getLists(s))).find((x) => x.id === id);
  assert.deepEqual([l.emoji, l.name], ["🏡", "House chores"]);
  await scoped("ana", famA, (s) => deleteList(s, id));
});

test("data layer: CRUD within own family; members share lists and tasks", async () => {
  const groceries = await scoped("ana", famA, (s) => createList(s, { name: " Groceries ", emoji: "🛒" }));
  await scoped("ben", famA, (s) => updateList(s, groceries, { name: "Grocery run", emoji: "🛒" }));
  const tid = await scoped("ben", famA, (s) =>
    createTask(s, { title: "Milk", listId: groceries, assignee: "together", dueDate: "2026-10-27", dueTime: "20:00", important: "on" }));
  const t = (await scoped("ana", famA, (s) => getTasks(s, { listId: groceries })))[0];
  assert.equal(t.id, tid);
  assert.equal(t.assigneeId, null);
  assert.equal(t.important, true);
  assert.equal(t.createdBy, "ben");
  assert.equal(t.dueAt.toISOString(), "2026-10-28T03:00:00.000Z"); // 8 PM PDT, family timezone
  await scoped("ana", famA, (s) => setTaskDone(s, tid, true));
  const done = (await scoped("ben", famA, (s) => getTasks(s, { listId: groceries })))[0];
  assert.equal(done.completedBy, "ana");
  await scoped("ben", famA, (s) => setTaskDone(s, tid, false));
  assert.equal((await scoped("ana", famA, (s) => getList(s, groceries))).open, 1);
  const forBen = await scoped("ana", famA, (s) => createTask(s, { title: "Fix sink", listId: homeA, assignee: "ben" }));
  assert.ok(forBen);
  await scoped("ana", famA, (s) => deleteList(s, groceries));
  assert.equal(await scoped("ana", famA, (s) => getList(s, groceries)), null);
});

test("data layer: a forged familyId or foreign ids never reach another family", async () => {
  // Ana passes family B's id: reads return nothing, writes are rejected by RLS.
  assert.deepEqual(await scoped("ana", famB, getLists), []);
  assert.deepEqual(await scoped("ana", famB, (s) => getTasks(s)), []);
  await assert.rejects(scoped("ana", famB, (s) => createList(s, { name: "x", emoji: "" })), /row-level security/);
  // Own scope, but ids from family B: treated as not found / invalid.
  await assert.rejects(scoped("ana", famA, (s) => updateList(s, homeB, { name: "x", emoji: "" })), ValidationError);
  await assert.rejects(scoped("ana", famA, (s) => createTask(s, { title: "x", listId: homeB, assignee: "together" })), /Pick a list/);
  await assert.rejects(scoped("ana", famA, (s) => createTask(s, { title: "x", listId: homeA, assignee: "cat" })), /Pick who/);
  const bTask = (await owner.query("select id from tasks where family_id=$1 limit 1", [famB])).rows[0].id;
  await assert.rejects(scoped("ana", famA, (s) => setTaskDone(s, bTask, true)), /Task not found/);
  assert.equal(await scoped("ana", famA, (s) => getList(s, homeB)), null);
  const [{ n }] = (await owner.query("select count(*)::int n from tasks where family_id=$1 and completed_at is not null", [famB])).rows;
  assert.equal(n, 0);
});

test("data layer: validation and last-list guard", async () => {
  await assert.rejects(scoped("ana", famA, (s) => createTask(s, { title: "  ", listId: homeA, assignee: "together" })), ValidationError);
  await assert.rejects(scoped("ana", famA, (s) => createList(s, { name: "Bad", emoji: "abc" })), ValidationError);
  await assert.rejects(scoped("ana", famA, (s) => deleteList(s, homeA)), /at least one list/);
});

test("removing a member turns their tasks into Together tasks", async () => {
  await owner.query("delete from family_members where user_id='ben'");
  const t = await scoped("ana", famA, (s) => getTasks(s, { listId: homeA }));
  const sink = t.find((x) => x.title === "Fix sink");
  assert.equal(sink.assigneeId, null);
  const [{ family_id }] = (await owner.query("select family_id from tasks where id=$1", [sink.id])).rows;
  assert.equal(family_id, famA);
});

test("My Tasks queries: open/done are scoped to the family; done newest first", async () => {
  const { getOpenTasks, getDoneTasks } = await import("../../src/lib/data/tasks.ts");
  const a1 = await scoped("ana", famA, (s) => createTask(s, { title: "first", listId: homeA, assignee: "together" }));
  const a2 = await scoped("ana", famA, (s) => createTask(s, { title: "second", listId: homeA, assignee: "ana" }));
  await scoped("ana", famA, (s) => setTaskDone(s, a1, true));
  await owner.query("update tasks set completed_at = now() - interval '3 days' where id = $1", [a1]);
  await scoped("ana", famA, (s) => setTaskDone(s, a2, true));
  const done = await scoped("ana", famA, (s) => getDoneTasks(s));
  assert.deepEqual(done.slice(0, 2).map((t) => t.id), [a2, a1]); // includes >24h old, newest first
  const open = await scoped("ana", famA, getOpenTasks);
  assert.ok(open.every((t) => !t.completedAt));
  await owner.query("update tasks set completed_at = now(), completed_by = 'cat' where family_id = $1", [famB]);
  assert.deepEqual(await scoped("ana", famB, (s) => getDoneTasks(s)), []);
  assert.ok((await scoped("ana", famA, (s) => getDoneTasks(s))).every((t) => t.id !== undefined && t.listId));
  assert.ok(!(await scoped("ana", famA, (s) => getDoneTasks(s))).some((t) => t.title === "secret B"));
  assert.ok(!(await scoped("ana", famA, getOpenTasks)).some((t) => t.title === "secret B"));
});

test("detail screen: update/delete by id are confined to the caller's family", async () => {
  const { getTask, updateTask, deleteTask } = await import("../../src/lib/data/tasks.ts");
  const mine = await scoped("ana", famA, (s) => createTask(s, { title: "Detail me", listId: homeA, assignee: "together" }));
  const theirs = (await owner.query("insert into tasks(family_id,list_id,title,created_by) values ($1,$2,'B only','cat') returning id", [famB, homeB])).rows[0].id;
  const edit = { title: "Edited", notes: "n", listId: homeA, assignee: "ana", color: "#7b61ff", dueDate: "2026-10-27", dueTime: "20:00", important: "on" };
  await scoped("ana", famA, (s) => updateTask(s, mine, edit));
  const t = await scoped("ana", famA, (s) => getTask(s, mine));
  assert.deepEqual([t.title, t.notes, t.assigneeId, t.color, t.important, t.dueAt.toISOString()], ["Edited", "n", "ana", "#7b61ff", true, "2026-10-28T03:00:00.000Z"]);
  // Clearing override and due date.
  await scoped("ana", famA, (s) => updateTask(s, mine, { ...edit, color: "", dueDate: "", dueTime: "", important: null }));
  const t2 = await scoped("ana", famA, (s) => getTask(s, mine));
  assert.deepEqual([t2.color, t2.dueAt, t2.important], [null, null, false]);
  await assert.rejects(scoped("ana", famA, (s) => updateTask(s, mine, { ...edit, color: "red" })), ValidationError);
  // Another family's task: invisible, not updatable, not deletable — own scope or forged scope.
  assert.equal(await scoped("ana", famA, (s) => getTask(s, theirs)), null);
  await assert.rejects(scoped("ana", famA, (s) => updateTask(s, theirs, edit)), /Task not found/);
  await assert.rejects(scoped("ana", famA, (s) => deleteTask(s, theirs)), /Task not found/);
  await assert.rejects(scoped("ana", famB, (s) => updateTask(s, theirs, { ...edit, listId: homeB, assignee: "together" })), /Task not found|Pick a list/); // RLS hides B's list too
  await assert.rejects(scoped("ana", famB, (s) => deleteTask(s, theirs)), /Task not found/);
  // Can't move own task into another family's list.
  await assert.rejects(scoped("ana", famA, (s) => updateTask(s, mine, { ...edit, listId: homeB })), /Pick a list/);
  const [b] = (await owner.query("select title from tasks where id=$1", [theirs])).rows;
  assert.equal(b.title, "B only");
  await scoped("ana", famA, (s) => deleteTask(s, mine));
  assert.equal(await scoped("ana", famA, (s) => getTask(s, mine)), null);
});
