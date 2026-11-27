// Alert gate sync with I/O injected (unit tested with mocks). Never logs ids, URLs, headers or bodies.
import type { Queryable } from "../../db/with-user.ts";
import { buildSchedule, GATE_MAX_TIMES, type GateFamily, type GateSchedule } from "../alert-gate.ts";
import { getFamilyAlertTimes, isFamilyMember } from "../data/task-alerts.ts";

/** The family's schedule computed as `ids.userId` (RLS). null when that user is no longer in the family. */
export async function familySchedule(tx: Queryable, ids: GateFamily, after: Date, now: Date): Promise<GateSchedule | null> {
  const s = { tx, ...ids };
  if (!(await isFamilyMember(s))) return null;
  return buildSchedule(ids, await getFamilyAlertTimes(s, after, GATE_MAX_TIMES + 1), now.getTime());
}

type PushDeps = { url: string; secret: string; fetcher?: typeof fetch; log?: (m: string) => void };

/** POST one schedule to the gate. Two attempts, short timeout, no redirects. Never throws. */
export async function pushSchedule(schedule: GateSchedule, deps: PushDeps): Promise<boolean> {
  const { url, secret, fetcher = fetch, log = () => {} } = deps;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetcher(url, {
        method: "POST", redirect: "manual", signal: AbortSignal.timeout(5_000), body: JSON.stringify(schedule),
        headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
      });
      await res.body?.cancel().catch(() => {});
      if (res.status === 200) return true;
      log(`alert-gate: schedule write failed (status ${res.status})`);
      if (res.status < 500) return false;
    } catch (e) {
      log(`alert-gate: schedule write failed (${e instanceof Error ? e.name : "error"})`);
    }
  }
  return false;
}
