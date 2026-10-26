// Activity feed (migration 0005): events logged in-transaction by the data layer; RLS isolation, forged actors, append-only.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import pg from "pg";
import { withUser } from "../../src/db/with-user.ts";
import { createList, getLists } from "../../src/lib/data/lists.ts";
import { createTask, deleteTask, setTaskDone, updateTask } from "../../src/lib/data/tasks.ts";
import { addChecklistItem, addComment, setChecklistItemDone } from "../../src/lib/data/task-extras.ts";
import { getActivity, logEvent } from "../../src/lib/data/activity.ts";

const OWNER_URL = process.env.DATABASE_URL;
const APP_PW = "ci-only-" + randomBytes(6).toString("hex");
let owner, app, famA, famC, listA, listC;
const as = (uid, fn) => withUser(app, uid, fn);
const scoped = (userId, familyId, fn) => as(userId, (tx) => fn({ tx, userId, familyId }));
const A = (fn) => scoped("ida", famA, fn);
const B = (fn) => scoped("jon", famA, fn);
const C = (fn) => scoped("kim", famC, fn);
const types = async (fn = A) => (await fn((s) => getActivity(s))).events.map((e) => e.type);

before(async () => {
  owner = new pg.Client({ connectionString: OWNER_URL });
  await owner.connect();
  await owner.query(`alter role app_rw login password '${APP_PW}'`);
  for (const id of ["ida", "jon", "kim"]) await owner.query(`insert into "user"(id, name, email) values ($1, $1, $1 || '@example.test') on conflict do nothing`, [id]);
  const u = new URL(OWNER_URL); u.username = "app_rw"; u.password = APP_PW;
  app = new pg.Client({ connectionString: u.toString() });
  await app.connect();
  famA = await as("ida", async (tx) => (await tx.query("select app.create_family('A','Ana','#3b7bf6') id")).rows[0].id);
  famC = await as("kim", async (tx) => (await tx.query("select app.create_family('C','Cal','#22a565') id")).rows[0].id);
  await owner.query("insert into family_members(family_id,user_id,display_name,color) values ($1,'jon','Ben','#ec4f9a')", [famA]);
  listA = (await A(getLists))[0].id; listC = (await C(getLists))[0].id;
});
after(async () => { await app?.end(); await owner?.end(); });

test("every action logs exactly one event, newest first, only on real state changes", async () => {
  const t = await A((s) => createTask(s, { title: "Trash", listId: listA, assignee: "together" }));
  await B((s) => setTaskDone(s, t, true));
  await B((s) => setTaskDone(s, t, true)); // no-op
  await A((s) => setTaskDone(s, t, false));
  await A((s) => setTaskDone(s, t, false)); // no-op
  await A((s) => updateTask(s, t, { title: "Trash", listId: listA, assignee: "jon" }));
  await A((s) => updateTask(s, t, { title: "Trash out", listId: listA, assignee: "jon" })); // same assignee: no event
  const item = await A((s) => addChecklistItem(s, t, "Bins"));
  await B((s) => setChecklistItemDone(s, item, true));
  await B((s) => setChecklistItemDone(s, item, true)); // already checked
  await B((s) => setChecklistItemDone(s, item, false)); // uncheck: not logged
  await B((s) => addComment(s, t, "On it\n tonight"));
  await A((s) => createList(s, { name: "Garden", emoji: "🌱" }));
  await A((s) => deleteTask(s, t));
  assert.deepEqual(await types(), ["task_deleted", "list_created", "comment_posted", "checklist_checked", "task_reassigned",
    "task_uncompleted", "task_completed", "task_created"]);
  const ev = (await A((s) => getActivity(s))).events;
  const by = Object.fromEntries(ev.map((e) => [e.type, e]));
  assert.equal(by.task_completed.actorId, "jon");
  assert.deepEqual(by.task_reassigned.meta, { from: null, to: "jon" });
  assert.equal(by.comment_posted.meta.excerpt, "On it tonight");
  assert.equal(by.checklist_checked.meta.item, "Bins");
  // Task deleted: events survive, task_id nulled, title snapshot kept.
  for (const e of ev.filter((e) => e.type !== "list_created")) {
    assert.equal(e.taskId, null); assert.equal(e.taskExists, false); assert.ok(e.taskTitle.startsWith("Trash"));
  }
});

test("repeat completion logs the completion but not the auto-spawned occurrence", async () => {
  const before = (await types()).length;
  const t = await A((s) => createTask(s, { title: "Water plants", listId: listA, assignee: "together", dueDate: "2026-10-25", repeat: "daily" }));
  await A((s) => setTaskDone(s, t, true));
  const all = await types();
  assert.equal(all.length, before + 2);
  assert.deepEqual(all.slice(0, 2), ["task_completed", "task_created"]);
});

test("cross-family isolation: data layer, forged scope, raw RLS", async () => {
  await C((s) => createTask(s, { title: "C secret", listId: listC, assignee: "together" }));
  assert.ok((await types(C)).length >= 1);
  assert.ok(!(await A((s) => getActivity(s))).events.some((e) => e.taskTitle === "C secret"));
  assert.deepEqual((await scoped("ida", famC, (s) => getActivity(s))).events, []);
  assert.equal((await as("ida", (tx) => tx.query("select * from activity_events where family_id=$1", [famC]))).rowCount, 0);
  await assert.rejects(scoped("ida", famC, (s) => logEvent(s, "list_created", { meta: { name: "x" } })), /row-level security/);
});

test("forged actors are rejected; events are append-only for app_rw", async () => {
  const ins = (actor) => as("ida", (tx) => tx.query("insert into activity_events(family_id,actor_id,type,meta) values ($1,$2,'list_created','{}')", [famA, actor]));
  await assert.rejects(ins("jon"), /row-level security/, "same-family member, but not me");
  await assert.rejects(ins("kim"), /row-level security|activity_events_actor_fk/, "other family's user");
  await ins("ida");
  await assert.rejects(as("ida", (tx) => tx.query("update activity_events set type='task_deleted' where family_id=$1", [famA])), /permission denied/);
  await assert.rejects(as("ida", (tx) => tx.query("delete from activity_events where family_id=$1", [famA])), /permission denied/);
  await assert.rejects(as("ida", (tx) => tx.query("insert into activity_events(family_id,actor_id,type,meta,created_at) values ($1,'ida','list_created','{}', now() - interval '1 year')", [famA])), /permission denied/);
  await assert.rejects(as("ida", (tx) => tx.query("insert into activity_events(family_id,actor_id,type,meta) values ($1,'ida','nope','{}')", [famA])), /check constraint/);
  await assert.rejects(as("ida", (tx) => tx.query("insert into activity_events(family_id,actor_id,type,meta) values ($1,'ida','list_created','[]')", [famA])), /check constraint/);
});

test("keyset pagination walks everything exactly once, newest first", async () => {
  for (let i = 0; i < 7; i++) await B((s) => createList(s, { name: `P${i}`, emoji: "" }));
  const all = (await A((s) => getActivity(s, undefined, 500))).events.map((e) => e.id);
  const seen = []; let cur;
  do { const p = await A((s) => getActivity(s, cur, 3)); seen.push(...p.events.map((e) => e.id)); cur = p.next; } while (cur);
  assert.deepEqual(seen, all);
  assert.deepEqual((await A((s) => getActivity(s, "garbage"))).events.map((e) => e.id), all.slice(0, 50));
});
