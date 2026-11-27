// Detail-page save toast: success/error mapping, coalescing of rapid saves, and wiring into every save path.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { toastFor, createToastController, SAVED_TEXT, FAILED_TEXT, OK_MS, ERROR_MS } from "../../src/lib/save-toast.ts";
const read = (p) => readFileSync(new URL(`../../src/${p}`, import.meta.url), "utf8");

function fakeTimers() {
  let now = 0, id = 0; const q = new Map();
  return {
    set: (fn, ms) => { q.set(++id, { fn, at: now + ms }); return id; },
    clear: (h) => q.delete(h),
    tick(ms) { now += ms; for (const [k, t] of [...q]) if (t.at <= now) { q.delete(k); t.fn(); } },
    get pending() { return q.size; },
  };
}

test("maps action results to toasts", () => {
  assert.equal(toastFor({}), null);
  assert.equal(toastFor(undefined), null);
  assert.deepEqual(toastFor({ ok: 1 }), { kind: "ok", text: SAVED_TEXT, ms: OK_MS });
  assert.deepEqual(toastFor({ error: "Title is required.", ok: 3 }), { kind: "error", text: FAILED_TEXT, ms: ERROR_MS });
  assert.equal(SAVED_TEXT, "Changes saved");
  assert.ok(OK_MS >= 1500 && OK_MS <= 2500 && ERROR_MS > OK_MS);
});

test("rapid saves coalesce into one toast and reset the timer", () => {
  const t = fakeTimers(); const seen = [];
  const c = createToastController((x) => seen.push(x), t);
  c.show(toastFor({ ok: 1 })); t.tick(1500);
  c.show(toastFor({ ok: 2 })); t.tick(1500);
  c.show(toastFor({ ok: 3 }));
  assert.equal(t.pending, 1, "never stacks timers");
  t.tick(1999); assert.equal(c.current?.kind, "ok");
  t.tick(1); assert.equal(c.current, null);
  assert.equal(seen.filter((x) => x === null).length, 1, "hidden once");
});

test("error stays longer and is not overwritten by a success in the same burst", () => {
  const t = fakeTimers(); const c = createToastController(() => {}, t);
  c.show(toastFor({ error: "x" })); c.show(toastFor({ ok: 1 }));
  assert.equal(c.current.kind, "error");
  t.tick(OK_MS); assert.equal(c.current.kind, "error");
  t.tick(ERROR_MS - OK_MS); assert.equal(c.current, null);
  c.show(toastFor({ ok: 2 })); assert.equal(c.current.kind, "ok");
  c.dispose(); assert.equal(t.pending, 0);
});

test("all detail save paths report results; toast is always mounted with live regions", () => {
  const detail = read("app/tasks/[id]/task-detail.tsx");
  // Task fields autosave with their own header status (no toast per keystroke); Complete/Delete errors show inline.
  assert.doesNotMatch(detail, /reportSave\(/);
  assert.match(detail, /onStatus: setStatus/);
  const extras = read("app/tasks/[id]/task-extras.tsx");
  assert.match(extras, /reportSave\(state\)/);
  assert.match(extras, /reportSave\(res\)/);
  assert.match(extras, /reportSave\(\{ error: msg \}\)/);
  assert.match(read("app/tasks/[id]/page.tsx"), /<SaveToast \/>/);
  const toast = read("app/save-toast.tsx");
  assert.match(toast, /role="status" aria-live="polite"/);
  assert.match(toast, /role="alert"/);
  assert.match(toast, /visualViewport/);
  const css = read("app/globals.css");
  assert.match(css, /\.toast-wrap \{ position: fixed; bottom: calc\(var\(--toast-nav, 0px\) \+ max\(env\(safe-area-inset-bottom\), 0px\) \+ var\(--toast-gap\)\)/);
  assert.doesNotMatch(css, /\.toast-wrap \{[^}]*\btop:/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \.toast \{ transition: none; \}/);
  assert.match(css, /\.toast-wrap \{[^}]*z-index: 30/);
});
