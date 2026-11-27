// UI PR 1 (H5): task detail autosave logic. Debounce + coalescing, serialized in-order saves, flush before leaving,
// error + retry, and no lost edits.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createAutosave, delayFor, shouldHoldLink, TYPE_DELAY_MS, PICK_DELAY_MS, NETWORK_ERROR } from "../../src/lib/autosave.ts";

function fakeTimers() {
  let now = 0, id = 0; const q = new Map();
  return {
    set: (fn, ms) => { q.set(++id, { fn, at: now + ms }); return id; },
    clear: (h) => q.delete(h),
    advance(ms) {
      now += ms;
      for (const [h, t] of [...q].sort((a, b) => a[1].at - b[1].at)) if (t.at <= now) { q.delete(h); t.fn(); }
    },
    get size() { return q.size; },
  };
}
const tick = () => new Promise((r) => setImmediate(r));

/** A fake form + server. `server` controls each save: resolve ok, resolve { error }, or reject. */
function setup({ initial = "t=a" } = {}) {
  const timers = fakeTimers();
  const form = { v: initial };
  const calls = []; // { snap, resolve, reject }
  const statuses = [];
  const db = { v: initial };
  const a = createAutosave({
    read: () => form.v, initial, timers,
    onStatus: (s) => statuses.push(s.kind === "error" ? `error:${s.retryable ? "retry" : "final"}` : s.kind),
    save: (snap) => new Promise((resolve, reject) => calls.push({
      snap,
      ok: () => { db.v = snap; resolve({ ok: 1 }); },
      invalid: (m) => resolve({ error: m }),
      fail: () => reject(new Error("offline")),
    })),
  });
  return { a, timers, form, calls, statuses, db };
}

test("debounce: a burst of typing becomes one save of the latest text", async () => {
  const { a, timers, form, calls } = setup();
  for (const v of ["t=ab", "t=abc", "t=abcd"]) { form.v = v; a.schedule(TYPE_DELAY_MS); timers.advance(300); }
  assert.equal(calls.length, 0, "nothing sent while typing");
  timers.advance(TYPE_DELAY_MS);
  await tick();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].snap, "t=abcd");
});

test("no save when nothing changed (schedule with the persisted snapshot)", async () => {
  const { a, timers, calls } = setup();
  a.schedule(PICK_DELAY_MS); timers.advance(PICK_DELAY_MS); await tick();
  assert.equal(calls.length, 0);
  assert.equal(a.dirty(), false);
});

test("saves are serialized: edits during an in-flight save go out next, in order; older can't overwrite newer", async () => {
  const { a, timers, form, calls, db } = setup();
  form.v = "t=1"; a.schedule(PICK_DELAY_MS); timers.advance(PICK_DELAY_MS); await tick();
  assert.equal(calls.length, 1);
  form.v = "t=2"; a.schedule(PICK_DELAY_MS); timers.advance(PICK_DELAY_MS); await tick();
  form.v = "t=3"; a.schedule(PICK_DELAY_MS); timers.advance(PICK_DELAY_MS); await tick();
  assert.equal(calls.length, 1, "second save waits for the first response");
  calls[0].ok(); await tick(); await tick();
  assert.equal(calls.length, 2, "edits made meanwhile coalesce into one follow-up save");
  assert.equal(calls[1].snap, "t=3");
  calls[1].ok(); await tick(); await tick();
  assert.equal(calls.length, 2);
  assert.equal(db.v, "t=3");
  assert.equal(a.dirty(), false);
});

test("flush (navigation, pagehide) sends pending edits now and resolves true only once saved", async () => {
  const { a, timers, form, calls } = setup();
  form.v = "t=typed"; a.schedule(TYPE_DELAY_MS);
  assert.equal(a.dirty(), true);
  const p = a.flush();
  assert.equal(timers.size, 0, "debounce timer cancelled");
  await tick();
  assert.equal(calls.length, 1);
  let done = null; p.then((v) => { done = v; });
  await tick();
  assert.equal(done, null, "navigation still waits");
  calls[0].ok(); await tick(); await tick();
  assert.equal(done, true);
  assert.equal(a.dirty(), false);
});

test("flush while a save is in flight waits for it and then sends anything newer", async () => {
  const { a, timers, form, calls } = setup();
  form.v = "t=1"; a.schedule(PICK_DELAY_MS); timers.advance(PICK_DELAY_MS); await tick();
  form.v = "t=2";
  let done = null; a.flush().then((v) => { done = v; });
  calls[0].ok(); await tick(); await tick();
  assert.equal(calls[1]?.snap, "t=2");
  calls[1].ok(); await tick(); await tick();
  assert.equal(done, true);
});

test("network error: status offers Retry, edits are kept (still dirty), Retry saves them", async () => {
  const { a, form, calls, statuses } = setup();
  form.v = "t=x";
  const p = a.flush(); await tick();
  calls[0].fail();
  assert.equal(await p, false, "navigation is not allowed to proceed");
  assert.deepEqual(a.status, { kind: "error", message: NETWORK_ERROR, retryable: true });
  assert.equal(a.dirty(), true, "edit not lost");
  const r = a.retry(); await tick();
  assert.equal(calls[1].snap, "t=x");
  calls[1].ok();
  assert.equal(await r, true);
  assert.deepEqual(statuses, ["saving", "error:retry", "saving", "saved"]);
});

test("validation error: shown without Retry, not re-sent in a loop, next edit is sent", async () => {
  const { a, timers, form, calls } = setup();
  form.v = "repeat=weekly";
  const p = a.flush(); await tick();
  calls[0].invalid("Repeating tasks need a due date.");
  assert.equal(await p, false);
  assert.equal(a.status.kind, "error");
  assert.equal(a.status.retryable, false);
  assert.equal(await a.flush(), false, "same refused snapshot is not re-sent");
  assert.equal(calls.length, 1);
  form.v = "repeat=weekly&dueDate=2026-12-01"; a.schedule(PICK_DELAY_MS); timers.advance(PICK_DELAY_MS); await tick();
  assert.equal(calls.length, 2);
  calls[1].ok(); await tick(); await tick();
  assert.equal(a.status.kind, "saved");
});

test("stop (task being deleted) cancels pending saves", async () => {
  const { a, timers, form, calls } = setup();
  form.v = "t=y"; a.schedule(TYPE_DELAY_MS);
  a.stop();
  timers.advance(TYPE_DELAY_MS); await tick();
  assert.equal(calls.length, 0);
  assert.equal(a.dirty(), false);
});

test("delayFor: typing waits for a pause, picks save almost at once", () => {
  assert.equal(delayFor({ tagName: "TEXTAREA" }), TYPE_DELAY_MS);
  assert.equal(delayFor({ tagName: "INPUT", type: "number" }), TYPE_DELAY_MS);
  assert.equal(delayFor({ tagName: "SELECT" }), PICK_DELAY_MS);
  assert.equal(delayFor({ tagName: "INPUT", type: "checkbox" }), PICK_DELAY_MS);
  assert.equal(delayFor({ tagName: "INPUT", type: "date" }), PICK_DELAY_MS);
  assert.ok(TYPE_DELAY_MS >= 600 && TYPE_DELAY_MS <= 1200 && PICK_DELAY_MS <= 400);
});

test("shouldHoldLink: in-app plain clicks are held; new tab, modified, other origin and same page are not", () => {
  const here = "https://app.test/tasks/1?from=%2F";
  const ev = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, defaultPrevented: false };
  assert.equal(shouldHoldLink({ href: "https://app.test/" }, ev, here), true);
  assert.equal(shouldHoldLink({ href: "/lists" }, ev, here), true);
  assert.equal(shouldHoldLink({ href: "/", target: "_blank" }, ev, here), false);
  assert.equal(shouldHoldLink({ href: "/", hasDownload: true }, ev, here), false);
  assert.equal(shouldHoldLink({ href: "/" }, { ...ev, metaKey: true }, here), false);
  assert.equal(shouldHoldLink({ href: "/" }, { ...ev, button: 1 }, here), false);
  assert.equal(shouldHoldLink({ href: "https://other.test/" }, ev, here), false);
  assert.equal(shouldHoldLink({ href: "#notes" }, ev, here), false);
});
