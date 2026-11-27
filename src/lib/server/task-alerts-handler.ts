// HTTP boundary with injected I/O: never log headers, request bodies, task details or raw errors.
import { parseGateFamilies, type GateFamily } from "../alert-gate.ts";
import type { AlertResult } from "./task-alerts-core.ts";

type Deps = {
  authorized: (authorization: string | null) => boolean;
  enabled: () => boolean;
  run: (now: Date, woken: GateFamily[]) => Promise<AlertResult>;
  log: (line: string) => void;
};

const COUNT_KEYS = ["claimed", "sent", "noDevice", "failed", "expired"] as const;

/** Optional JSON body from the alert gate: { families: [{ familyId, userId }] }. Anything else -> []. */
async function wokenFamilies(req: Request): Promise<GateFamily[]> {
  if (req.method !== "POST") return [];
  try {
    const text = await req.text();
    return text && text.length <= 16_384 ? parseGateFamilies(JSON.parse(text)) : [];
  } catch { return []; }
}

export async function handleTaskAlerts(req: Request, deps: Deps): Promise<Response> {
  const reply = (httpStatus: number, result: { status: "ok" | "disabled" | "error" | "unauthorized" } & Partial<Omit<AlertResult, "status">>) => {
    // Counts only: schedules carry family/user ids and never go to logs.
    const counts: Record<string, unknown> = { status: result.status };
    for (const k of COUNT_KEYS) if (result[k] !== undefined) counts[k] = result[k];
    if (result.schedules) counts.schedules = result.schedules.length;
    deps.log(JSON.stringify({ event: "task-alerts", httpStatus, ...counts }));
    return Response.json(result, { status: httpStatus });
  };
  if (!deps.authorized(req.headers.get("authorization"))) return reply(401, { status: "unauthorized" });
  if (!deps.enabled()) return reply(200, { status: "disabled" });
  try {
    return reply(200, await deps.run(new Date(), await wokenFamilies(req)));
  } catch {
    return reply(500, { status: "error" });
  }
}
