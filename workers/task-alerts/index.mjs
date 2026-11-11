// No public HTTP invocation. Only the platform's scheduled event calls the production endpoint.
const COUNT_KEYS = ["claimed", "sent", "noDevice", "failed", "expired"];
const RETRYABLE = new Set([408, 429, 500, 502, 503, 504]);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function readResult(response) {
  // Never log the raw body; cap reads even for a misconfigured upstream.
  const reader = response.body?.getReader();
  if (!reader) return null;
  const parts = []; let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 4096) return null;
      parts.push(value);
    }
    const bytes = new Uint8Array(length); let offset = 0;
    for (const part of parts) { bytes.set(part, offset); offset += part.byteLength; }
    const body = JSON.parse(new TextDecoder().decode(bytes));
    if (!body || typeof body !== "object") return null;
    const safe = { status: ["ok", "disabled", "error"].includes(body.status) ? body.status : "invalid" };
    for (const key of COUNT_KEYS) {
      if (Number.isSafeInteger(body[key]) && body[key] >= 0) safe[key] = body[key];
    }
    return safe;
  } catch { return null; }
  finally { await reader.cancel().catch(() => {}); }
}

export async function callTaskAlerts(env, scheduledTime, deps = {}) {
  const fetcher = deps.fetcher ?? fetch;
  const log = deps.log ?? ((line) => console.log(line));
  const pause = deps.pause ?? wait;
  // Do not send credentials to arbitrary destinations or follow redirects.
  if (env.TASK_ALERTS_URL !== "https://family-todo-sable.vercel.app/api/cron/task-alerts" || !env.CRON_SECRET) {
    log(JSON.stringify({ event: "task-alerts-cron", outcome: "configuration-error" }));
    throw new Error("Task alert scheduler configuration missing or invalid");
  }
  for (let attempt = 1; attempt <= 3; attempt++) {
    let response;
    try {
      response = await fetcher(env.TASK_ALERTS_URL, {
        method: "POST", redirect: "manual", signal: AbortSignal.timeout(60_000),
        headers: { Authorization: `Bearer ${env.CRON_SECRET}` },
      });
    } catch {
      // No exception text: fetch errors may contain URLs or headers.
      log(JSON.stringify({ event: "task-alerts-cron", scheduledTime, attempt, outcome: "network-error" }));
      if (attempt === 3) throw new Error("Task alert scheduler network failure");
      await pause(5000); continue;
    }
    const result = await readResult(response);
    log(JSON.stringify({ event: "task-alerts-cron", scheduledTime, attempt, httpStatus: response.status, result }));
    if (response.status === 200 && result?.status === "ok") return result;
    if (RETRYABLE.has(response.status) && attempt < 3) { await pause(5000); continue; }
    throw new Error("Task alert scheduler upstream did not return 200/ok");
  }
}

const worker = {
  async scheduled(controller, env) {
    await callTaskAlerts(env, controller.scheduledTime);
  },
  async fetch() { return new Response("Not found", { status: 404 }); },
};

export default worker;
