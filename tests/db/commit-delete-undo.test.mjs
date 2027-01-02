// Beacon delete route's data path: deleteTask is idempotent, and another household's task is never deleted.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import pg from "pg";
import { withUser } from "../../src/db/with-user.ts";
import { createTask, deleteTask, getTask } from "../../src/lib/data/tasks.ts";
import { getLists } from "../../src/lib/data/lists.ts";

const OWNER_URL = process.env.DATABASE_URL;
const APP_PW = "ci-only-" + randomBytes(6).toString("hex");
let owner, app, famA, famB, homeA, homeB;

before(async () => {
  owner = new pg.Client({ connectionString: OWNER_URL });
  await owner.connect();
  await owner.query("alter role app_rw login password '" + APP_PW + "'");
  for (const id of ["undo-ana", "undo-cat"]) {
    await owner.query("insert into " + '"user"' + "(id, name, email) values ($1, $1, $1 || '@example.test') on conflict do nothing", [id]);
  }
  const u = new URL(OWNER_URL);
  u.username = "app_rw";
  u.password = APP_PW;
  app = new pg.Client({ connectionString: u.toString() });
  await app.connect();
  famA = await as("undo-ana", async (tx) => (await tx.query("select app.create_family('Undo A','Ana','#3b7bf6') id")).rows[0].id);
  famB = await as("undo-cat", async (tx) => (await tx.query("select app.create_family('Undo B','Cat','#22a565') id")).rows[0].id);
  homeA = await scoped("undo-ana", famA, getLists).then((l) => l[0].id);
  homeB = await scoped("undo-cat", famB, getLists).then((l) => l[0].id);
});
after(async () => { await app?.end(); await owner?.end(); });

const as = (uid, fn) => withUser(app, uid, fn);
const scoped = (userId, familyId, fn) => as(userId, (tx) => fn({ tx, userId, familyId }));
const exists = async (id) => (await owner.query("select 1 from tasks where id=$1", [id])).rowCount === 1;

test("committing a delete twice is a no-op the second time", async () => {
  const id = await scoped("undo-ana", famA, (s) => createTask(s, { title: "Beacon me", listId: homeA, assignee: "together" }));
  await scoped("undo-ana", famA, (s) => deleteTask(s, id));
  assert.equal(await exists(id), false);
  await assert.rejects(scoped("undo-ana", famA, (s) => deleteTask(s, id)), /Task not found/);
  assert.equal(await exists(id), false);
});

test("a beacon delete cannot remove another household's task", async () => {
  const theirs = await scoped("undo-cat", famB, (s) => createTask(s, { title: "B keeps this", listId: homeB, assignee: "together" }));
  await assert.rejects(scoped("undo-ana", famA, (s) => deleteTask(s, theirs)), /Task not found/);
  await assert.rejects(scoped("undo-ana", famB, (s) => deleteTask(s, theirs)), /Task not found/);
  assert.equal(await exists(theirs), true);
  assert.equal((await scoped("undo-cat", famB, (s) => getTask(s, theirs)))?.title, "B keeps this");
});
