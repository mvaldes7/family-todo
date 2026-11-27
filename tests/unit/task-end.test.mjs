// REV-059: Complete / Delete never leave task detail locked. A thrown action unlocks the page, resumes autosave and
// shows an error; a successful Delete's redirect is re-thrown for Next instead of swallowed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runComplete, runDelete, COMPLETE_FAILED, DELETE_FAILED } from "../../src/lib/task-end.ts";
import { SIGNED_OUT_TEXT } from "../../src/lib/autosave.ts";

/** Fake page: `ending` drives inert form + disabled buttons (busy = ending !== null), like task-detail.tsx. */
function page({ finishOk = true } = {}) {
  const log = [];
  const st = { ending: null, error: null, resumed: 0, stopped: false };
  const auto = {
    finish: async () => { log.push("finish"); if (finishOk) st.stopped = true; return finishOk; },
    abandon: async () => { log.push("abandon"); st.stopped = true; },
    resume: () => { log.push("resume"); st.resumed++; st.stopped = false; },
  };
  const deps = { auto, setEnding: (v) => { st.ending = v; log.push(`ending:${v}`); }, setError: (e) => { st.error = e; } };
  const busy = () => st.ending !== null;
  return { st, log, deps, busy };
}
class RedirectErr extends Error { constructor() { super("NEXT_REDIRECT"); this.digest = "NEXT_REDIRECT;push;/;307;"; } }
const nextRethrow = (e) => { if (e instanceof RedirectErr) throw e; };

test("Complete that throws (network/500): unlocked, buttons enabled, autosave resumed, retryable error shown", async () => {
  const { st, log, deps, busy } = page();
  await runComplete({ ...deps, call: async () => { throw new Error("Failed to fetch"); } });
  assert.equal(busy(), false, "form no longer inert; Complete/Delete enabled");
  assert.equal(st.resumed, 1);
  assert.equal(st.stopped, false, "autosave running again");
  assert.deepEqual(st.error, { message: COMPLETE_FAILED, retry: "done" });
  assert.deepEqual(log, ["ending:done", "finish", "resume", "ending:null"]);
});

test("Complete success and Complete validation/auth result: unlocked and resumed; auth has no Retry", async () => {
  const ok = page();
  await runComplete({ ...ok.deps, call: async () => ({}) });
  assert.equal(ok.busy(), false); assert.equal(ok.st.resumed, 1); assert.equal(ok.st.error, null);
  const auth = page();
  await runComplete({ ...auth.deps, call: async () => ({ error: SIGNED_OUT_TEXT, code: "auth" }) });
  assert.equal(auth.busy(), false);
  assert.deepEqual(auth.st.error, { message: SIGNED_OUT_TEXT, retry: null });
});

test("Complete when finish() fails: nothing completed, no resume (autosave never stopped), page unlocked", async () => {
  const { st, log, deps, busy } = page({ finishOk: false });
  let called = false;
  await runComplete({ ...deps, call: async () => { called = true; return {}; } });
  assert.equal(called, false);
  assert.equal(st.resumed, 0);
  assert.equal(busy(), false);
  assert.deepEqual(log, ["ending:done", "finish", "ending:null"]);
});

test("Delete that throws (network/500): unlocked, buttons enabled, autosave resumed, retryable error shown", async () => {
  const { st, log, deps, busy } = page();
  await runDelete({ ...deps, rethrow: nextRethrow, call: async () => { throw new Error("500"); } });
  assert.equal(busy(), false);
  assert.equal(st.resumed, 1);
  assert.deepEqual(st.error, { message: DELETE_FAILED, retry: "delete" });
  assert.deepEqual(log, ["ending:delete", "abandon", "resume", "ending:null"]);
});

test("Delete success: Next's redirect error is re-thrown (not swallowed); page stays locked while it navigates", async () => {
  const { st, deps, busy } = page();
  await assert.rejects(runDelete({ ...deps, rethrow: nextRethrow, call: async () => { throw new RedirectErr(); } }), RedirectErr);
  assert.equal(st.resumed, 0, "no autosave on a deleted task");
  assert.equal(busy(), true);
  assert.equal(st.error, null);
});

test("Delete returning an error result: unlocked, resumed, message without Retry", async () => {
  const { st, deps, busy } = page();
  await runDelete({ ...deps, rethrow: nextRethrow, call: async () => ({ error: "Task not found." }) });
  assert.equal(busy(), false); assert.equal(st.resumed, 1);
  assert.deepEqual(st.error, { message: "Task not found.", retry: null });
});

test("task detail wires the flows with Next's unstable_rethrow and a live Retry", () => {
  const d = readFileSync(new URL("../../src/app/tasks/[id]/task-detail.tsx", import.meta.url), "utf8");
  assert.match(d, /import \{ unstable_rethrow, useRouter \} from "next\/navigation";/);
  assert.match(d, /startEnd\(\(\) => runComplete\(\{ auto: a, call: \(\) => completeTaskAction\(\{\}, fd\), setEnding, setError: setEndError \}\)\);/);
  assert.match(d, /startEnd\(\(\) => runDelete\(\{ auto: a, call: \(\) => deleteTaskAction\(\{\}, endFd\(\)\), setEnding, setError: setEndError, rethrow: unstable_rethrow \}\)\);/);
  assert.match(d, /const busy = ending !== null;/);
  assert.match(d, /<form id="task-form" ref=\{formRef\} inert=\{busy \|\| undefined\}/);
  const msg = d.slice(d.indexOf('<div className="detail-msg" aria-live="polite">'), d.indexOf("</div>", d.indexOf('className="detail-msg"')));
  assert.match(msg, /endRetry \? <button type="button" className="as-retry detail-retry"/);
});
