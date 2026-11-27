// Daily summary run, with I/O injected (tested against the real DB with web-push mocked).
import type { Queryable } from "../../db/with-user.ts";
import { claimDailySummaries, getOwnPushTargets } from "../data/daily-summary.ts";
import { getOpenTasks } from "../data/tasks.ts";
import { summarize, summaryPayload } from "../daily-summary.ts";
import { payloadFor } from "../push/payload.ts";
import type { RunAs, SendFn, Vapid } from "../push/send.ts";

export type SummaryDeps = {
  vapid: Vapid | null; sendEnabled: boolean;
  runAsSystem: <T>(fn: (tx: Queryable) => Promise<T>) => Promise<T>;
  runAs: RunAs; sendOne: SendFn; log?: (m: string) => void;
  /** Called per claimed member (DB already awake): opportunistic alert-gate refresh. Must not throw. */
  afterMember?: (ids: { userId: string; familyId: string }) => void;
};

export type SummaryResult = { status: "disabled" | "ok"; claimed: number; sent: number; empty: number; failed: number };

export async function runDailySummary(now: Date, deps: SummaryDeps): Promise<SummaryResult> {
  const { vapid, sendEnabled, runAsSystem, runAs, sendOne, log = () => {}, afterMember } = deps;
  const res: SummaryResult = { status: "ok", claimed: 0, sent: 0, empty: 0, failed: 0 };
  // Flag off or push not configured: don't even claim, so turning it on later the same morning still sends.
  if (!sendEnabled || !vapid) return { ...res, status: "disabled" };
  const claims = await runAsSystem((tx) => claimDailySummaries(tx, now));
  res.claimed = claims.length;
  for (const c of claims) {
    try { afterMember?.({ userId: c.userId, familyId: c.familyId }); } catch { /* best effort */ }
    try {
      const { payload, targets } = await runAs(c.userId, async (tx) => {
        const s = { tx, userId: c.userId, familyId: c.familyId };
        return { payload: summaryPayload(summarize(await getOpenTasks(s), c.userId, now, c.timeZone)), targets: await getOwnPushTargets(s) };
      });
      if (!payload) { res.empty++; continue; }
      for (const t of targets) {
        try { await sendOne(t, JSON.stringify(payloadFor(payload, t.hideDetails)), vapid); res.sent++; }
        catch (e) { res.failed++; log(`daily-summary: send failed (status ${(e as { statusCode?: number }).statusCode ?? "none"})`); }
      }
    } catch (e) {
      res.failed++; log(`daily-summary: member failed (${e instanceof Error ? e.name : "error"})`);
    }
  }
  return res;
}
