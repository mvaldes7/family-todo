// TSK-029: reopening a repeating task removes the next occurrence it spawned, only while that copy is untouched.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import pg from "pg";
import { withUser } from "../../src/db/with-user.ts";
import { getLists } from "../../src/lib/data/lists.ts";
import { createTask, getTask, getTasks, setTaskDone, updateTask } from "../../src/lib/data/tasks.ts";
import { addChecklistItem, addComment, getChecklist, renameChecklistItem, setChecklistItemDone } from "../../src/lib/data/task-extras.ts";

const OWNER_URL = process.env.DATABASE_URL;
const APP_PW = "ci-only-" + randomBytes(6).toString("hex");
let owner, app, fam, list;
const as = (uid, fn) => withUser(app, uid, fn);
const R = (fn) => as("ria", (tx) => fn({ tx, userId: "ria", familyId: fam }));
const exists = async (id) => (await owner.query("select 1 from tasks where id=$1", [id])).rows.length > 0;
const openCopies = async (title) => (await R(getTasks)).filter((t) => t.title === title && !t.completedAt).length;
const repeating = async (title, items = []) => {
  const id = await R((s) => createTask(s, { title, listId: list, assignee: "together", dueDate: "2099-05-01", repeat: "daily" }));
  for (const it of items) await R((s) => addChecklistItem(s, id, it));
  const next = await R((s) => setTaskDone(s, id, true));
  assert.ok(next);
  return { id, next };
};

before(async () => {
  owner = new pg.Client({ connectionString: OWNER_URL });
  await owner.connect();
  await owner.query(`alter role app_rw login password '${APP_PW}'`);
  await owner.query(`insert into "user"(id, name, email) values ('ria', 'ria', 'ria@example.test') on conflict do nothing`);
  const u = new URL(OWNER_URL); u.username = "app_rw"; u.password = APP_PW;
  app = new pg.Client({ connectionString: u.toString() });
  await app.connect();
  fam = await as("ria", async (tx) => (await tx.query("select app.create_family('Ri','Ria','#3b7bf6') id")).rows[0].id);
  list = (await R(getLists))[0].id;
});
after(async () => { await app?.end(); await owner?.end(); });

test("untouched spawned occurrence (with carried checklist) is removed on reopen; one open copy remains", async () => {
  const { id, next } = await repeating("Plants", ["Water", "Feed"]);
  assert.deepEqual((await R((s) => getChecklist(s, next))).map((i) => [i.title, i.done]), [["Water", false], ["Feed", false]]);
  await R((s) => setTaskDone(s, id, false));
  assert.equal(await exists(next), false);
  assert.equal((await R((s) => getTask(s, id))).nextTaskId, null);
  assert.equal(await openCopies("Plants"), 1);
  // Completing again spawns exactly one new occurrence, checklist carried over unchecked.
  const n2 = await R((s) => setTaskDone(s, id, true));
  assert.ok(n2);
  assert.equal(await openCopies("Plants"), 1);
  assert.equal((await R((s) => getChecklist(s, n2))).length, 2);
});

for (const [name, touch] of [
  ["edited", (n) => R((s) => updateTask(s, n, { title: "Edited", listId: list, assignee: "together", repeat: "daily" }))],
  ["commented", (n) => R((s) => addComment(s, n, "started"))],
  ["checklist item checked", async (n) => { const c = await R((s) => getChecklist(s, n)); await R((s) => setChecklistItemDone(s, c[0].id, true)); }],
  ["checked then unchecked", async (n) => { const c = await R((s) => getChecklist(s, n)); await R((s) => setChecklistItemDone(s, c[0].id, true)); await R((s) => setChecklistItemDone(s, c[0].id, false)); }],
  ["checklist item renamed", async (n) => { const c = await R((s) => getChecklist(s, n)); await R((s) => renameChecklistItem(s, c[0].id, "Other")); }],
  ["checklist item added", (n) => R((s) => addChecklistItem(s, n, "Extra"))],
  ["completed", (n) => R((s) => setTaskDone(s, n, true))],
]) {
  test(`touched occurrence is kept on reopen: ${name}`, async () => {
    const { id, next } = await repeating(`Keep ${name}`, ["Step"]);
    await touch(next);
    await R((s) => setTaskDone(s, id, false));
    assert.equal(await exists(next), true);
    // Link kept, so completing the reopened task again doesn't spawn a third copy.
    assert.equal((await R((s) => getTask(s, id))).nextTaskId, next);
    assert.equal(await R((s) => setTaskDone(s, id, true)), null);
  });
}

test("reopening a non-repeating task or an already-open task deletes nothing", async () => {
  const id = await R((s) => createTask(s, { title: "Once", listId: list, assignee: "together" }));
  const n = (await owner.query("select count(*)::int n from tasks where family_id=$1", [fam])).rows[0].n;
  await R((s) => setTaskDone(s, id, true));
  await R((s) => setTaskDone(s, id, false));
  await R((s) => setTaskDone(s, id, false));
  assert.equal((await owner.query("select count(*)::int n from tasks where family_id=$1", [fam])).rows[0].n, n);
});
