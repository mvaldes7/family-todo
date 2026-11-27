// family-todo-task-alerts: gated task-alert scheduler.
//
// The app pushes each family's upcoming alert fire times to the AlertGate Durable Object (SQLite-backed, Workers
// Free) over POST /v1/schedule. The object's alarm calls the app's task-alerts endpoint ONLY when an alert is due;
// with nothing due there is no alarm, no cron and no request to the app or Neon. There is deliberately no cron:
// scheduled() never calls the app, so re-adding the old */5 trigger (dashboard or config) cannot restore polling.
import * as gate from "./gate.mjs";

const APP_URL = "https://family-todo-sable.vercel.app/api/cron/task-alerts";
const COUNT_KEYS = ["claimed", "sent", "noDevice", "failed", "expired"];
const RETRYABLE = new Set([408, 429, 500, 502, 503, 504]);
const MAX_RESPONSE_BYTES = 64 * 1024;
const MAX_REQUEST_BYTES = 8 * 1024;
const GATE_NAME = "family-todo-alert-gate";
const TOO_LARGE = Symbol("too-large");
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const logLine = (line) => console.log(line);

async function readBody(body, limit) {
  const reader = body?.getReader();
  if (!reader) return null;
  const parts = []; let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) return TOO_LARGE;
      parts.push(value);
    }
    const bytes = new Uint8Array(length); let offset = 0;
    for (const part of parts) { bytes.set(part, offset); offset += part.byteLength; }
    return new TextDecoder().decode(bytes);
  } catch { return null; }
  finally { await reader.cancel().catch(() => {}); }
}

/** Allowlisted counts (for logs) plus the gate fields. Never logs or keeps the raw body. */
async function readResult(response) {
  const text = await readBody(response.body, MAX_RESPONSE_BYTES);
  if (typeof text !== "string") return null;
  try {
    const body = JSON.parse(text);
    if (!body || typeof body !== "object") return null;
    const counts = { status: ["ok", "disabled", "error"].includes(body.status) ? body.status : "invalid" };
    for (const key of COUNT_KEYS) {
      if (Number.isSafeInteger(body[key]) && body[key] >= 0) counts[key] = body[key];
    }
    const through = typeof body.claimedThrough === "string" ? Date.parse(body.claimedThrough) : NaN;
    return {
      counts,
      claimedThrough: Number.isSafeInteger(through) ? through : undefined,
      schedules: Array.isArray(body.schedules) ? body.schedules.slice(0, gate.MAX_FAMILIES_PER_CALL) : [],
    };
  } catch { return null; }
}

/**
 * Calls the app's task-alerts endpoint for the due families. Refuses to run without a non-empty due list: this is
 * the code guard that keeps an ungated (polling) caller from ever coming back.
 */
export async function callTaskAlerts(env, due, deps = {}) {
  const fetcher = deps.fetcher ?? fetch;
  const log = deps.log ?? logLine;
  const pause = deps.pause ?? wait;
  if (!Array.isArray(due?.families) || due.families.length === 0) {
    log(JSON.stringify({ event: "task-alerts-cron", outcome: "refused-ungated" }));
    throw new Error("Refusing to call the app: no due alert");
  }
  // Do not send credentials to arbitrary destinations or follow redirects.
  if (env.TASK_ALERTS_URL !== APP_URL || !env.CRON_SECRET) {
    log(JSON.stringify({ event: "task-alerts-cron", outcome: "configuration-error" }));
    throw new Error("Task alert scheduler configuration missing or invalid");
  }
  const body = JSON.stringify({ families: due.families });
  const scheduledTime = due.scheduledTime;
  for (let attempt = 1; attempt <= 3; attempt++) {
    let response;
    try {
      response = await fetcher(env.TASK_ALERTS_URL, {
        method: "POST", redirect: "manual", signal: AbortSignal.timeout(60_000), body,
        headers: { Authorization: `Bearer ${env.CRON_SECRET}`, "Content-Type": "application/json" },
      });
    } catch {
      // No exception text: fetch errors may contain URLs or headers.
      log(JSON.stringify({ event: "task-alerts-cron", scheduledTime, attempt, outcome: "network-error" }));
      if (attempt === 3) throw new Error("Task alert scheduler network failure");
      await pause(5000); continue;
    }
    const result = await readResult(response);
    log(JSON.stringify({ event: "task-alerts-cron", scheduledTime, attempt, families: due.families.length, httpStatus: response.status, result: result?.counts ?? null }));
    // "disabled" (TASK_ALERTS_SEND off) is terminal, not an error to retry: the gate consumes the due times.
    if (response.status === 200 && (result?.counts.status === "ok" || result?.counts.status === "disabled")) return result;
    if (RETRYABLE.has(response.status) && attempt < 3) { await pause(5000); continue; }
    throw new Error("Task alert scheduler upstream did not return 200/ok");
  }
}

const enc = new TextEncoder();
/** Constant-time bearer check (compares SHA-256 digests, so length differences don't leak either). */
export async function bearerOk(header, secret) {
  if (!secret || typeof header !== "string") return false;
  const [a, b] = await Promise.all([header, `Bearer ${secret}`].map(async (s) => new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s)))));
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

const json = (body, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** One global gate object. Only the Worker's authenticated routes and its own alarm reach it. */
export class AlertGate {
  constructor(ctx, env, deps = {}) { this.ctx = ctx; this.env = env; this.deps = deps; }
  now() { return this.deps.now ? this.deps.now() : Date.now(); }
  log(entry) { (this.deps.log ?? logLine)(JSON.stringify({ event: "alert-gate", ...entry })); }
  async load() { return (await this.ctx.storage.get("state")) ?? gate.emptyState(); }
  async save(state, now) {
    await this.ctx.storage.put("state", state);
    const at = gate.nextAlarmAt(state, now);
    if (at === null) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(at);
    return at;
  }

  async fetch(request) {
    const now = this.now();
    const path = new URL(request.url).pathname;
    if (request.method === "GET" && path === "/status") return json(gate.summarize(gate.prune(await this.load(), now), now));
    if (request.method !== "POST" || path !== "/schedule") return json({ error: "not-found" }, 404);
    let input;
    try { input = JSON.parse(await request.text()); } catch { return json({ error: "invalid" }, 400); }
    const s = gate.cleanSchedule(input, now);
    if (!s) return json({ error: "invalid" }, 400);
    const state = gate.applySchedule(gate.prune(await this.load(), now), s, now);
    const nextAlarmAt = await this.save(state, now);
    this.log({ outcome: "schedule", times: s.times.length, families: Object.keys(state.families).length, nextAlarmAt });
    return json({ status: "ok", nextAlarmAt });
  }

  async alarm() {
    const start = this.now();
    let state = gate.prune(await this.load(), start);
    const blocked = gate.blockedReason(state, start);
    if (blocked) {
      const nextAlarmAt = await this.save(state, start);
      this.log({ outcome: "skip", reason: blocked, nextAlarmAt });
      return;
    }
    const families = gate.dueFamilies(state, start);
    let result = null;
    try { result = await callTaskAlerts(this.env, { families, scheduledTime: start }, this.deps); } catch { result = null; }
    // Reload: schedule writes may have landed while the app call was in flight.
    const end = this.now();
    state = await this.load();
    state = result ? gate.recordSuccess(state, start, result) : gate.recordFailure(state, start);
    state = gate.prune(state, end);
    // Never throw: platform retries would bypass the backoff and budget. The next alarm is set explicitly.
    const nextAlarmAt = await this.save(state, end);
    this.log({ outcome: result ? "called" : "call-failed", families: families.length, nextAlarmAt, ...gate.summarize(state, end) });
  }
}

const worker = {
  async fetch(request, env) {
    const url = new URL(request.url);
    const route = request.method === "POST" && url.pathname === "/v1/schedule" ? "/schedule"
      : request.method === "GET" && url.pathname === "/v1/status" ? "/status" : null;
    if (!route) return new Response("Not found", { status: 404 });
    if (!(await bearerOk(request.headers.get("authorization"), env.CRON_SECRET))) return json({ error: "unauthorized" }, 401);
    let body;
    if (route === "/schedule") {
      if (Number(request.headers.get("content-length") ?? "0") > MAX_REQUEST_BYTES) return json({ error: "too-large" }, 413);
      const text = await readBody(request.body, MAX_REQUEST_BYTES);
      if (text === TOO_LARGE) return json({ error: "too-large" }, 413);
      if (typeof text !== "string") return json({ error: "invalid" }, 400);
      body = text;
    }
    if (!env.ALERT_GATE) return json({ error: "gate-unavailable" }, 503);
    const stub = env.ALERT_GATE.get(env.ALERT_GATE.idFromName(GATE_NAME));
    return stub.fetch(`https://alert-gate${route}`, { method: request.method, body, headers: body ? { "Content-Type": "application/json" } : {} });
  },
  // Intentionally inert. Task alerts are driven by the AlertGate alarm, never by a cron. If a cron trigger is ever
  // re-added (dashboard, API or config), it only logs; it never calls the app or Neon.
  async scheduled(controller) {
    logLine(JSON.stringify({ event: "task-alerts-cron", scheduledTime: controller?.scheduledTime, outcome: "ignored-no-cron-polling" }));
  },
};

export default worker;
