// Alert gate (Cloudflare Durable Object in workers/task-alerts): pure helpers shared by the app's write path and
// the task-alerts run. No I/O here. The gate only ever learns opaque family/user ids and fire times (epoch ms).
type Env = Record<string, string | undefined>;

/** Must match MAX_TIMES in workers/task-alerts/gate.mjs (asserted by tests). */
export const GATE_MAX_TIMES = 25;
/** Must match MAX_FAMILIES_PER_CALL in workers/task-alerts/gate.mjs. */
export const GATE_MAX_FAMILIES_PER_RUN = 50;

export type GateFamily = { familyId: string; userId: string };
export type GateSchedule = GateFamily & { computedAt: number; times: number[]; truncated: boolean };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const USER_ID = /^[A-Za-z0-9_-]{1,128}$/;
// The shared secret is only ever sent to this Worker's own workers.dev hostname over https.
const GATE_ORIGIN = /^https:\/\/family-todo-task-alerts\.[a-z0-9-]+\.workers\.dev$/;

/** Schedule endpoint from TASK_ALERT_GATE_URL (the Worker origin), or null when unset/invalid (gate sync off). */
export function gateScheduleUrl(env: Env = process.env): string | null {
  const raw = env.TASK_ALERT_GATE_URL?.trim().replace(/\/+$/, "");
  return raw && GATE_ORIGIN.test(raw) ? `${raw}/v1/schedule` : null;
}

/** Full snapshot of a family's upcoming fire times (sorted, unique, capped). */
export function buildSchedule(ids: GateFamily, times: number[], computedAt: number): GateSchedule {
  const sorted = [...new Set(times.filter((t) => Number.isSafeInteger(t)))].sort((a, b) => a - b);
  return { ...ids, computedAt, times: sorted.slice(0, GATE_MAX_TIMES), truncated: sorted.length > GATE_MAX_TIMES };
}

/** Families the gate woke the app for (task-alerts request body). Invalid or missing input -> []. */
export function parseGateFamilies(body: unknown): GateFamily[] {
  const list = (body as { families?: unknown } | null)?.families;
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>(), out: GateFamily[] = [];
  for (const f of list.slice(0, GATE_MAX_FAMILIES_PER_RUN)) {
    const { familyId, userId } = (f ?? {}) as Record<string, unknown>;
    if (typeof familyId !== "string" || !UUID.test(familyId) || typeof userId !== "string" || !USER_ID.test(userId)) continue;
    const id = familyId.toLowerCase();
    if (seen.has(id)) continue;
    seen.add(id); out.push({ familyId: id, userId });
  }
  return out;
}
