// Task alerts run, with I/O injected (tested against the real DB with web-push mocked).
import type { Queryable } from "../../db/with-user.ts";
import { getOwnPushTargets } from "../data/daily-summary.ts";
import { forgetPushEndpoint } from "../data/push.ts";
import { claimTaskAlerts } from "../data/task-alerts.ts";
import { payloadFor } from "../push/payload.ts";
import type { RunAs, SendFn, Vapid } from "../push/send.ts";
import { CLAIM_WINDOW_MINUTES, declarativePayload, taskAlertPayload } from "../task-alerts.ts";
import type { GateFamily, GateSchedule } from "../alert-gate.ts";
import { familySchedule } from "./alert-gate-core.ts";

export type AlertDeps = {
  vapid: Vapid | null; sendEnabled: boolean; origin: string | null;
  runAsSystem: <T>(fn: (tx: Queryable) => Promise<T>) => Promise<T>;
  runAs: RunAs; sendOne: SendFn; log?: (m: string) => void;
};

export type AlertResult = {
  status: "disabled" | "ok"; claimed: number; sent: number; noDevice: number; failed: number; expired: number;
  /** Gate fields (ok runs only): the claim covered everything at or before this instant; fresh family schedules. */
  claimedThrough?: string; schedules?: GateSchedule[];
};

/**
 * `woken` = families the Cloudflare alert gate woke the app for. After the claim (which still covers every family
 * and dedupes atomically), each woken or claimed family's next fire times are recomputed under RLS as a member and
 * returned, so the gate can set its next alarm without polling.
 */
export async function runTaskAlerts(now: Date, deps: AlertDeps, woken: GateFamily[] = []): Promise<AlertResult> {
  const { vapid, sendEnabled, origin, runAsSystem, runAs, sendOne, log = () => {} } = deps;
  const res: AlertResult = { status: "ok", claimed: 0, sent: 0, noDevice: 0, failed: 0, expired: 0 };
  // Flag off or push not configured: don't claim, so nothing is marked sent while sending is off.
  if (!sendEnabled || !vapid || !origin) return { ...res, status: "disabled" };
  const claims = await runAsSystem((tx) => claimTaskAlerts(tx, now, CLAIM_WINDOW_MINUTES));
  res.claimed = claims.length;
  for (const c of claims) {
    try {
      const ids = { userId: c.userId, familyId: c.familyId };
      // The recipient's own devices, read as the recipient (RLS: own rows only).
      const targets = await runAs(c.userId, (tx) => getOwnPushTargets({ ...ids, tx }));
      if (!targets.length) { res.noDevice++; continue; }
      const p = taskAlertPayload({ taskId: c.taskId, title: c.title, dueAt: c.dueAt }, now, c.timeZone);
      const gone: string[] = [];
      for (const t of targets) {
        try { await sendOne(t, JSON.stringify(declarativePayload(payloadFor(p, t.hideDetails), origin)), vapid); res.sent++; }
        catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) { res.expired++; gone.push(t.endpoint); }
          else { res.failed++; log(`task-alerts: send failed (status ${code ?? "none"})`); }
        }
      }
      if (gone.length) await runAs(c.userId, async (tx) => { for (const g of gone) await forgetPushEndpoint({ ...ids, tx }, g); });
    } catch (e) {
      res.failed++; log(`task-alerts: alert failed (${e instanceof Error ? e.name : "error"})`);
    }
  }
  // Recompute schedules: claimed families first (the claim's recipient is a member), then the woken ones.
  const families = new Map<string, GateFamily>();
  for (const c of claims) if (!families.has(c.familyId)) families.set(c.familyId, { familyId: c.familyId, userId: c.userId });
  for (const f of woken) if (!families.has(f.familyId)) families.set(f.familyId, f);
  const schedules: GateSchedule[] = [];
  for (const ids of families.values()) {
    try {
      const s = await runAs(ids.userId, (tx) => familySchedule(tx, ids, now, now));
      if (s) schedules.push(s);
    } catch (e) {
      log(`task-alerts: schedule failed (${e instanceof Error ? e.name : "error"})`);
    }
  }
  return { ...res, claimedThrough: now.toISOString(), schedules };
}
