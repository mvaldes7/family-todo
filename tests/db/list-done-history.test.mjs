// List-page Done history: older completions only, newest first, keyset pagination, family/list scoped.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import pg from "pg";
import { withUser } from "../../src/db/with-user.ts";
import { createList, getList, getLists } from "../../src/lib/data/lists.ts";
import { createTask, getListDoneHistory, getTasks, setTaskDone } from "../../src/lib/data/tasks.ts";

const OWNER_URL = process.env.DATABASE_URL;
const APP_PW = "ci-only-" + randomBytes(6).toString("hex");
let owner, app, famA, famB, homeA, gardenA, homeB;

before(async () => {
  owner = new pg.Client({ connectionString: OWNER_URL });
  await owner.connect();
  await owner.query(`alter role app_rw login password '${APP_PW}'`);
  for (const id of ["mia", "leo"]) {
    await owner.query(`insert into "user"(id, name, email) values ($1, $1, $1 || '@example.test') on conflict do nothing`, [id]);
  }
  const u = new URL(OWNER_URL);
  u.username = "app_rw";
  u.password = APP_PW;
  app = new pg.Client({ connectionString: u.toString() });
  await app.connect();
  famA = await as("mia", async (tx) => (await tx.query("select app.create_family('DoneA','Mia','#3b7bf6') id")).rows[0].id);
  famB = await as("leo", async (tx) => (await tx.query("select app.create_family('DoneB','Leo','#22a565') id")).rows[0].id);
});
after(async () => { await app?.end(); await owner?.end(); });

const as = (uid, fn) => withUser(app, uid, fn);
const scoped = (userId, familyId, fn) => as(userId, (tx) => fn({ tx, userId, familyId }));

async function completeAgo(id, interval) {
  await scoped("mia", famA, (s) => setTaskDone(s, id, true));
  await owner.query(`update tasks set completed_at = now() - interval '${interval}' where id = $1`, [id]);
}

test("seeds lists", async () => {
  homeA = (await scoped("mia", famA, getLists))[0].id;
  homeB = (await scoped("leo", famB, getLists))[0].id;
  gardenA = await scoped("mia", famA, (s) => createList(s, { name: "Garden", emoji: "🌱" }));
});

test("recent completions stay in getTasks; older ones are history only", async () => {
  const recent = await scoped("mia", famA, (s) => createTask(s, { title: "recent", listId: homeA, assignee: "together" }));
  const almost = await scoped("mia", famA, (s) => createTask(s, { title: "almost", listId: homeA, assignee: "together" }));
  const exact = await scoped("mia", famA, (s) => createTask(s, { title: "exact", listId: homeA, assignee: "together" }));
  const older = await scoped("mia", famA, (s) => createTask(s, { title: "older", listId: homeA, assignee: "together" }));
  const otherList = await scoped("mia", famA, (s) => createTask(s, { title: "garden old", listId: gardenA, assignee: "together" }));
  const otherFam = await scoped("leo", famB, (s) => createTask(s, { title: "b old", listId: homeB, assignee: "together" }));
  await scoped("mia", famA, (s) => setTaskDone(s, recent, true));
  await completeAgo(almost, "23 hours");
  await completeAgo(exact, "24 hours");
  await completeAgo(older, "3 days");
  await scoped("mia", famA, (s) => setTaskDone(s, otherList, true));
  await owner.query("update tasks set completed_at = now() - interval '3 days' where id = $1", [otherList]);
  await scoped("leo", famB, (s) => setTaskDone(s, otherFam, true));
  await owner.query("update tasks set completed_at = now() - interval '3 days' where id = $1", [otherFam]);

  const active = await scoped("mia", famA, (s) => getTasks(s, { listId: homeA }));
  const activeIds = new Set(active.map((t) => t.id));
  assert.ok(activeIds.has(recent));
  assert.ok(activeIds.has(almost));
  assert.ok(!activeIds.has(exact), "exactly 24h ago leaves the active window");
  assert.ok(!activeIds.has(older));
  assert.ok(!activeIds.has(otherList));

  const hist = await scoped("mia", famA, (s) => getListDoneHistory(s, { listId: homeA }));
  const histIds = hist.tasks.map((t) => t.id);
  assert.ok(histIds.includes(exact));
  assert.ok(histIds.includes(older));
  assert.ok(!histIds.includes(recent));
  assert.ok(!histIds.includes(almost));
  assert.ok(!histIds.includes(otherList));
  assert.ok(!histIds.includes(otherFam));
  assert.ok(hist.total >= 2);
  assert.deepEqual(await scoped("mia", famA, (s) => getListDoneHistory(s, { listId: "not-a-uuid" })), { tasks: [], next: null, total: 0 });
  assert.deepEqual(await scoped("mia", famB, (s) => getListDoneHistory(s, { listId: homeB })), { tasks: [], next: null, total: 0 });
  assert.ok(!(await scoped("mia", famA, (s) => getListDoneHistory(s, { listId: homeA }))).tasks.some((t) => t.title === "b old"));
});

test("header done count equals recent active completions plus older history", async () => {
  const list = await scoped("mia", famA, (s) => getList(s, homeA));
  const activeDone = (await scoped("mia", famA, (s) => getTasks(s, { listId: homeA }))).filter((t) => t.completedAt).length;
  const older = await scoped("mia", famA, (s) => getListDoneHistory(s, { listId: homeA }));
  assert.equal(list.done, activeDone + older.total);
});

test("history is newest first and paginates on completed_at plus id", async () => {
  const ids = [];
  for (let i = 0; i < 25; i++) {
    const id = await scoped("mia", famA, (s) => createTask(s, { title: `page-${i}`, listId: gardenA, assignee: "together" }));
    await scoped("mia", famA, (s) => setTaskDone(s, id, true));
    await owner.query("update tasks set completed_at = now() - interval '2 days' - interval '1 second' * $2 where id = $1", [id, i]);
    ids.push(id);
  }
  const all = await scoped("mia", famA, (s) => getListDoneHistory(s, { listId: gardenA, limit: 100 }));
  assert.equal(all.total, 26); // 25 paged + earlier "garden old"
  assert.deepEqual(all.tasks.slice(0, 25).map((t) => t.id), ids); // i=0 is newest
  assert.equal(all.next, null);

  const p1 = await scoped("mia", famA, (s) => getListDoneHistory(s, { listId: gardenA, limit: 10 }));
  assert.equal(p1.tasks.length, 10);
  assert.equal(p1.total, 26);
  assert.ok(p1.next);
  const p2 = await scoped("mia", famA, (s) => getListDoneHistory(s, { listId: gardenA, before: p1.next, limit: 10 }));
  assert.equal(p2.tasks.length, 10);
  assert.ok(p2.next);
  const p3 = await scoped("mia", famA, (s) => getListDoneHistory(s, { listId: gardenA, before: p2.next, limit: 10 }));
  assert.equal(p3.tasks.length, 6);
  assert.equal(p3.next, null);
  assert.deepEqual([...p1.tasks, ...p2.tasks, ...p3.tasks].map((t) => t.id), all.tasks.map((t) => t.id));
  const bad = await scoped("mia", famA, (s) => getListDoneHistory(s, { listId: gardenA, before: "garbage", limit: 10 }));
  assert.deepEqual(bad.tasks.map((t) => t.id), p1.tasks.map((t) => t.id));
});

test("equal completed_at values are ordered by id descending", async () => {
  const a = await scoped("mia", famA, (s) => createTask(s, { title: "tie-a", listId: gardenA, assignee: "together" }));
  const b = await scoped("mia", famA, (s) => createTask(s, { title: "tie-b", listId: gardenA, assignee: "together" }));
  await scoped("mia", famA, (s) => setTaskDone(s, a, true));
  await scoped("mia", famA, (s) => setTaskDone(s, b, true));
  const stamp = new Date(Date.now() - 25 * 3600 * 1000).toISOString(); // older than 24h, newer than the paged rows
  await owner.query("update tasks set completed_at = $2 where id = any($1::uuid[])", [[a, b], stamp]);
  const page = await scoped("mia", famA, (s) => getListDoneHistory(s, { listId: gardenA, limit: 10 }));
  const tied = page.tasks.filter((t) => t.id === a || t.id === b);
  assert.equal(tied.length, 2);
  assert.deepEqual(tied.map((t) => t.id), [a, b].sort().reverse());
});
