// Checklist items + comments (migration 0004): data layer, RLS family isolation, delete-own-only comments.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import pg from "pg";
import { withUser } from "../../src/db/with-user.ts";
import { getLists } from "../../src/lib/data/lists.ts";
import { createTask, deleteTask, getTask, getTasks, setTaskDone } from "../../src/lib/data/tasks.ts";
import {
  addChecklistItem, addComment, deleteChecklistItem, deleteComment, getChecklist, getComments,
  moveChecklistItem, renameChecklistItem, setChecklistItemDone,
} from "../../src/lib/data/task-extras.ts";

const OWNER_URL = process.env.DATABASE_URL;
const APP_PW = "ci-only-" + randomBytes(6).toString("hex");
let owner, app, famU, famW, taskU, taskW;
const as = (uid, fn) => withUser(app, uid, fn);
const scoped = (userId, familyId, fn) => as(userId, (tx) => fn({ tx, userId, familyId }));
const U = (fn) => scoped("una", famU, fn);
const V = (fn) => scoped("vic", famU, fn);
const W = (fn) => scoped("wes", famW, fn);

before(async () => {
  owner = new pg.Client({ connectionString: OWNER_URL });
  await owner.connect();
  await owner.query(`alter role app_rw login password '${APP_PW}'`);
  for (const id of ["una", "vic", "wes"]) await owner.query(`insert into "user"(id, name, email) values ($1, $1, $1 || '@example.test') on conflict do nothing`, [id]);
  const u = new URL(OWNER_URL); u.username = "app_rw"; u.password = APP_PW;
  app = new pg.Client({ connectionString: u.toString() });
  await app.connect();
  famU = await as("una", async (tx) => (await tx.query("select app.create_family('U','Una','#3b7bf6') id")).rows[0].id);
  famW = await as("wes", async (tx) => (await tx.query("select app.create_family('W','Wes','#22a565') id")).rows[0].id);
  await owner.query("insert into family_members(family_id,user_id,display_name,color) values ($1,'vic','Vic','#ec4f9a')", [famU]);
  const listU = (await U(getLists))[0].id, listW = (await W(getLists))[0].id;
  taskU = await U((s) => createTask(s, { title: "Groceries", listId: listU, assignee: "together" }));
  taskW = await W((s) => createTask(s, { title: "W task", listId: listW, assignee: "together" }));
});
after(async () => { await app?.end(); await owner?.end(); });

test("checklist: add, check, rename, reorder, delete, and x-of-y counts on task rows", async () => {
  const a = await U((s) => addChecklistItem(s, taskU, " Milk "));
  const b = await V((s) => addChecklistItem(s, taskU, "Eggs"));
  const c = await U((s) => addChecklistItem(s, taskU, "Bread"));
  await V((s) => setChecklistItemDone(s, a, true));
  await U((s) => renameChecklistItem(s, b, "Eggs (dozen)"));
  await U((s) => moveChecklistItem(s, c, -1));
  assert.deepEqual((await U((s) => getChecklist(s, taskU))).map((i) => [i.title, i.done]), [["Milk", true], ["Bread", false], ["Eggs (dozen)", false]]);
  const row = (await U(getTasks)).find((t) => t.id === taskU);
  assert.deepEqual([row.checklistDone, row.checklistTotal], [1, 3]);
  await U((s) => deleteChecklistItem(s, b));
  const t = await U((s) => getTask(s, taskU));
  assert.deepEqual([t.checklistDone, t.checklistTotal], [1, 2]);
  await assert.rejects(U((s) => addChecklistItem(s, taskU, "   ")), /can't be empty/);
});

test("checklist: cross-family isolation (data layer + raw RLS)", async () => {
  const itemW = await W((s) => addChecklistItem(s, taskW, "W secret"));
  await assert.rejects(U((s) => addChecklistItem(s, taskW, "x")), /Task not found/);
  await assert.rejects(scoped("una", famW, (s) => addChecklistItem(s, taskW, "x")), /Task not found/, "forged scope");
  await assert.rejects(U((s) => setChecklistItemDone(s, itemW, true)), /Item not found/);
  await assert.rejects(scoped("una", famW, (s) => renameChecklistItem(s, itemW, "pwned")), /Item not found/);
  await assert.rejects(scoped("una", famW, (s) => deleteChecklistItem(s, itemW)), /Item not found/);
  assert.deepEqual(await scoped("una", famW, (s) => getChecklist(s, taskW)), []);
  assert.equal((await as("una", (tx) => tx.query("select * from task_checklist_items where family_id=$1", [famW]))).rowCount, 0);
  assert.equal((await as("una", (tx) => tx.query("update task_checklist_items set title='pwned' where id=$1", [itemW]))).rowCount, 0);
  assert.equal((await as("una", (tx) => tx.query("delete from task_checklist_items where id=$1", [itemW]))).rowCount, 0);
  await assert.rejects(as("una", (tx) => tx.query("insert into task_checklist_items(family_id,task_id,title) values ($1,$2,'x')", [famW, taskW])), /row-level security/);
  // Own family_id but the other family's task: same-family FK rejects it.
  await assert.rejects(as("una", (tx) => tx.query("insert into task_checklist_items(family_id,task_id,title) values ($1,$2,'x')", [famU, taskW])), /task_checklist_items_task_fk/);
  assert.equal((await owner.query("select title from task_checklist_items where id=$1", [itemW])).rows[0].title, "W secret");
  assert.equal((await app.query("select count(*)::int n from task_checklist_items")).rows[0].n, 0, "no user -> nothing");
});

test("comments: post with author; other member can't delete mine (data layer + RLS); I can", async () => {
  const mine = await U((s) => addComment(s, taskU, " Getting these after work "));
  const vics = await V((s) => addComment(s, taskU, "Thanks!"));
  const list = await V((s) => getComments(s, taskU));
  assert.deepEqual(list.map((c) => [c.authorId, c.body]), [["una", "Getting these after work"], ["vic", "Thanks!"]]);
  assert.ok(list[0].createdAt instanceof Date);

  await assert.rejects(V((s) => deleteComment(s, mine)), /Comment not found/);
  assert.equal((await as("vic", (tx) => tx.query("delete from task_comments where id=$1", [mine]))).rowCount, 0, "RLS: delete-own-only");
  assert.equal((await owner.query("select count(*)::int n from task_comments where id=$1", [mine])).rows[0].n, 1);
  // No editing comments at all, and no posting as someone else.
  await assert.rejects(as("vic", (tx) => tx.query("update task_comments set body='edited' where id=$1", [vics])), /permission denied/);
  await assert.rejects(as("vic", (tx) => tx.query("insert into task_comments(family_id,task_id,author_id,body) values ($1,$2,'una','fake')", [famU, taskU])), /row-level security/);

  await U((s) => deleteComment(s, mine));
  assert.deepEqual((await U((s) => getComments(s, taskU))).map((c) => c.body), ["Thanks!"]);
  await assert.rejects(U((s) => addComment(s, taskU, "")), /can't be empty/);
});

test("comments: cross-family isolation", async () => {
  const cW = await W((s) => addComment(s, taskW, "W private"));
  await assert.rejects(U((s) => addComment(s, taskW, "hi")), /Task not found/);
  await assert.rejects(scoped("una", famW, (s) => addComment(s, taskW, "hi")), /Task not found/);
  assert.deepEqual(await scoped("una", famW, (s) => getComments(s, taskW)), []);
  assert.equal((await as("una", (tx) => tx.query("select * from task_comments where family_id=$1", [famW]))).rowCount, 0);
  assert.equal((await as("una", (tx) => tx.query("delete from task_comments where id=$1", [cW]))).rowCount, 0);
  await assert.rejects(as("una", (tx) => tx.query("insert into task_comments(family_id,task_id,author_id,body) values ($1,$2,'una','x')", [famW, taskW])), /row-level security/);
  await assert.rejects(as("una", (tx) => tx.query("insert into task_comments(family_id,task_id,author_id,body) values ($1,$2,'una','x')", [famU, taskW])), /task_comments_task_fk/);
  assert.equal((await owner.query("select count(*)::int n from task_comments where id=$1", [cW])).rows[0].n, 1);
});

test("repeat spawn copies the checklist unchecked; deleting a task removes its items and comments", async () => {
  const listU = (await U(getLists))[0].id;
  const r = await U((s) => createTask(s, { title: "Weekly shop", listId: listU, assignee: "together", dueDate: "2099-01-05", repeat: "weekly" }));
  const i1 = await U((s) => addChecklistItem(s, r, "Fruit"));
  await U((s) => addChecklistItem(s, r, "Veg"));
  await U((s) => setChecklistItemDone(s, i1, true));
  await U((s) => addComment(s, r, "note"));
  const next = await U((s) => setTaskDone(s, r, true));
  assert.deepEqual((await U((s) => getChecklist(s, next))).map((i) => [i.title, i.done]), [["Fruit", false], ["Veg", false]]);
  assert.deepEqual(await U((s) => getComments(s, next)), [], "comments stay with their occurrence");
  await U((s) => deleteTask(s, r));
  assert.equal((await owner.query("select count(*)::int n from task_checklist_items where task_id=$1", [r])).rows[0].n, 0);
  assert.equal((await owner.query("select count(*)::int n from task_comments where task_id=$1", [r])).rows[0].n, 0);
});
