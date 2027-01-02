import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { UNDO_WINDOW_MS, newPendingDelete, parsePendingDelete, remainingMs, supersededPending } from "../../src/lib/pending-delete.ts";

const read = (path) => readFileSync(new URL("../../src/" + path, import.meta.url), "utf8");

test("undo window is about 6 seconds", () => {
  assert.equal(UNDO_WINDOW_MS, 6000);
  const p = newPendingDelete("t1", "/lists/x", null, 1000);
  assert.equal(p.deadline, 7000);
  assert.equal(remainingMs(p, 3000), 4000);
  assert.equal(remainingMs(p, 9000), 0);
});

test("only the most recent delete stays undoable; the earlier one is committed", () => {
  const first = newPendingDelete("t1", "/", null, 0);
  assert.equal(supersededPending(null, "t2"), null);
  assert.equal(supersededPending(first, "t2"), first);
  assert.equal(supersededPending(first, "t1"), null, "deleting the same pending task again keeps it");
});

test("stored pending delete survives a reload and rejects bad data", () => {
  const p = newPendingDelete("t1", "/lists/x", { kind: "add", deleted: "t1" }, 0);
  assert.deepEqual(parsePendingDelete(JSON.stringify(p)), p);
  assert.equal(parsePendingDelete(null), null);
  assert.equal(parsePendingDelete("not json"), null);
  assert.equal(parsePendingDelete(JSON.stringify({ id: 1 })), null);
});

test("undo toast wiring: Undo button, polite live region, hidden pending row, 44px target", () => {
  const host = read("app/delete-focus.tsx");
  assert.ok(host.includes(">Undo</button>"));
  assert.ok(host.includes('role="status" aria-live="polite"'));
  assert.ok(host.includes("onNavClick, true"));
  assert.ok(host.includes("rowsFor(p.id)[0]?.querySelector"));
  assert.ok(!read("app/task-row.tsx").includes("deleteTaskAction"), "row deletes wait for the undo window");
  const css = read("app/globals.css");
  assert.ok(css.includes(".task-swipe[data-pending-delete] { display: none; }"));
  assert.ok(css.includes(".undo-toast-btn { min-height: 44px; min-width: 44px;"));
  assert.ok(css.includes(".toast { transition: none; }"));
});
