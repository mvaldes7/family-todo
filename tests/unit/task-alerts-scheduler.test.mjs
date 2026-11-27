import { test } from "node:test";
import assert from "node:assert/strict";
import worker, { callTaskAlerts } from "../../workers/task-alerts/index.mjs";
import { handleTaskAlerts } from "../../src/lib/server/task-alerts-handler.ts";
import { runTaskAlerts } from "../../src/lib/server/task-alerts-core.ts";

const env = { TASK_ALERTS_URL: "https://family-todo-sable.vercel.app/api/cron/task-alerts", CRON_SECRET: "unit-test-only" };
const ok = { status: "ok", claimed: 1, sent: 1, noDevice: 0, failed: 0, expired: 0 };
const now = Date.parse("2026-11-11T00:00:00Z");
const due = { families: [{ familyId: "0b6f4c1e-1111-4222-8333-944455556666", userId: "user_1" }], scheduledTime: now };

function caller(fetcher) {
  const lines = [], waits = [];
  return { lines, waits, deps: { fetcher, log: (line) => lines.push(JSON.parse(line)), pause: async (ms) => waits.push(ms) } };
}

test("Worker matches POST/bearer call, timestamps and allowlisted counts only", async () => {
  const c = caller(async (url, init) => {
    assert.equal(url, env.TASK_ALERTS_URL);
    assert.equal(init.method, "POST"); assert.equal(init.redirect, "manual");
    assert.equal(init.headers.Authorization, `Bearer ${env.CRON_SECRET}`);
    assert.ok(init.signal instanceof AbortSignal);
    assert.deepEqual(JSON.parse(init.body), { families: due.families });
    return Response.json({ ...ok, debug: env.CRON_SECRET, endpoint: "private" });
  });
  assert.deepEqual((await callTaskAlerts(env, due, c.deps)).counts, ok);
  assert.deepEqual(c.lines, [{ event: "task-alerts-cron", scheduledTime: now, attempt: 1, families: 1, httpStatus: 200, result: ok }]);
  assert.doesNotMatch(JSON.stringify(c.lines), /unit-test-only|private/);
  assert.equal((await worker.fetch(new Request("https://gate.test/"), env)).status, 404);
});

test("Worker retries transient HTTP failures twice with 5s delays", async () => {
  let n = 0;
  const c = caller(async () => ++n < 3 ? new Response("secret server error", { status: 503 }) : Response.json(ok));
  await callTaskAlerts(env, due, c.deps);
  assert.equal(n, 3); assert.deepEqual(c.waits, [5000, 5000]);
  assert.deepEqual(c.lines.map((l) => l.httpStatus), [503, 503, 200]);
  assert.doesNotMatch(JSON.stringify(c.lines), /secret server error/);
});

test("Worker treats disabled as terminal (no retry) and fails unauthorized, redirects, malformed/oversized without leaking body", async () => {
  const d = caller(async () => Response.json({ status: "disabled" }));
  assert.equal((await callTaskAlerts(env, due, d.deps)).counts.status, "disabled");
  assert.deepEqual(d.waits, []);
  for (const response of [new Response("secret", { status: 401 }),
    new Response(null, { status: 302 }), new Response("invalid-secret-json"), new Response("secret".repeat(20_000)), Response.json(null)]) {
    const c = caller(async () => response);
    await assert.rejects(callTaskAlerts(env, due, c.deps), /did not return 200\/ok/);
    assert.equal(c.lines.length, 1); assert.deepEqual(c.waits, []);
    assert.doesNotMatch(JSON.stringify(c.lines), /secret/);
  }
});

test("Worker fails safely on missing config and network errors", async () => {
  let calls = 0;
  const c = caller(async () => { calls++; throw new Error(`network ${env.CRON_SECRET}`); });
  await assert.rejects(callTaskAlerts({ ...env, CRON_SECRET: "" }, due, c.deps), /configuration/);
  await assert.rejects(callTaskAlerts({ ...env, TASK_ALERTS_URL: "https://evil.test" }, due, c.deps), /configuration/);
  assert.equal(calls, 0);
  await assert.rejects(callTaskAlerts(env, due, c.deps), /network failure/);
  assert.equal(calls, 3); assert.doesNotMatch(JSON.stringify(c.lines), /unit-test-only/);
});

test("route: unauthorized and disabled do not run; success/error have sanitized status logs", async () => {
  let runs = 0; const lines = [];
  const deps = { authorized: (a) => a === "Bearer unit-test-only", enabled: () => true,
    run: async () => { runs++; return ok; }, log: (line) => lines.push(JSON.parse(line)) };
  const req = new Request("https://ft.test/api/cron/task-alerts", { headers: { authorization: "Bearer unit-test-only" } });
  assert.equal((await handleTaskAlerts(new Request(req.url), deps)).status, 401);
  const disabled = await handleTaskAlerts(req, { ...deps, enabled: () => false });
  assert.equal(disabled.status, 200); assert.deepEqual(await disabled.json(), { status: "disabled" });
  assert.equal(runs, 0);
  assert.deepEqual(await (await handleTaskAlerts(req, deps)).json(), ok);
  const failed = await handleTaskAlerts(req, { ...deps, run: async () => { throw new Error("private error"); } });
  assert.equal(failed.status, 500); assert.deepEqual(await failed.json(), { status: "error" });
  assert.deepEqual(lines.map((l) => l.httpStatus), [401, 200, 200, 500]);
  assert.equal(lines[2].expired, 0); assert.doesNotMatch(JSON.stringify(lines), /private|unit-test-only/);
});

test("send loop reports aggregate expired 404/410 separately from other failures", async () => {
  const removed = [], lines = [];
  const tx = { query: async (sql, args) => {
    if (sql.includes("claim_task_alerts")) return { rows: [{ task_id: "t", family_id: "f", user_id: "u", title: "private title", due_at: new Date(now), time_zone: "America/Los_Angeles", slot: 1 }] };
    if (sql.includes("from push_subscriptions")) return { rows: [404, 410, 500, 200].map((code) => ({ user_id: "u", endpoint: `https://push.test/${code}`, p256dh: "private", auth: "private" })) };
    if (sql.includes("forget_push_endpoint")) { removed.push(args[0]); return { rows: [] }; }
    throw new Error("unexpected query");
  } };
  const deps = { vapid: { publicKey: "test", privateKey: "test", subject: "mailto:test@example.test" }, sendEnabled: true,
    origin: "https://ft.test", runAsSystem: (fn) => fn(tx), runAs: (_uid, fn) => fn(tx),
    sendOne: async (target) => { const code = Number(target.endpoint.split("/").pop()); if (code !== 200) throw { statusCode: code }; },
    log: (line) => lines.push(line) };
  const result = await runTaskAlerts(new Date(now), deps);
  assert.deepEqual(result, { status: "ok", claimed: 1, sent: 1, noDevice: 0, failed: 1, expired: 2, claimedThrough: new Date(now).toISOString(), schedules: [] });
  assert.deepEqual(removed, ["https://push.test/404", "https://push.test/410"]);
  assert.doesNotMatch(JSON.stringify(lines), /private|push.test/);
  assert.deepEqual(await runTaskAlerts(new Date(now), { ...deps, sendEnabled: false }), { ...ok, status: "disabled", claimed: 0, sent: 0 });
});
