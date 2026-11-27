import "server-only";
// Keeps the Cloudflare alert gate in sync with the DB so the scheduler wakes the app (and Neon) only when an alert
// is due. Runs after the response (next/server after()), on its own transaction as the acting user; never throws,
// never blocks a save. Off unless TASK_ALERTS_SEND=1 and TASK_ALERT_GATE_URL + CRON_SECRET are set.
import { after } from "next/server";
import { gateScheduleUrl, type GateFamily } from "../alert-gate.ts";
import { CLAIM_WINDOW_MINUTES, isTaskAlertsSendEnabled } from "../task-alerts.ts";
import { familySchedule, pushSchedule } from "./alert-gate-core.ts";
import { runAsUser } from "./db.ts";

/** Opportunistic (read-path) syncs per family per server instance at most this often. Writes always sync. */
const OPPORTUNISTIC_MS = 15 * 60_000;
const lastSync = new Map<string, number>();

export async function syncAlertGateNow(ids: GateFamily): Promise<boolean> {
  const url = gateScheduleUrl(), secret = process.env.CRON_SECRET;
  if (!isTaskAlertsSendEnabled() || !url || !secret) return false;
  const log = (m: string) => console.error(m);
  try {
    const now = new Date();
    const schedule = await runAsUser(ids.userId, (tx) => familySchedule(tx, ids, new Date(now.getTime() - CLAIM_WINDOW_MINUTES * 60_000), now));
    return schedule ? await pushSchedule(schedule, { url, secret, log }) : false;
  } catch (e) {
    log(`alert-gate: sync failed (${e instanceof Error ? e.name : "error"})`);
    return false;
  }
}

/**
 * Schedule a gate sync after the response. Call after any committed write that can change a family's alert times
 * (task create/edit/complete/reopen/delete, repeats, list delete, alert pref, member removal). `opportunistic`
 * syncs (page loads, daily summary) are throttled and self-heal a missed write or seed a fresh gate.
 */
export function syncAlertGateLater(ids: GateFamily, opts: { opportunistic?: boolean } = {}): void {
  if (!isTaskAlertsSendEnabled() || !gateScheduleUrl() || !process.env.CRON_SECRET) return;
  const now = Date.now();
  if (opts.opportunistic && now - (lastSync.get(ids.familyId) ?? 0) < OPPORTUNISTIC_MS) return;
  lastSync.set(ids.familyId, now);
  if (lastSync.size > 1000) lastSync.clear();
  const run = () => syncAlertGateNow(ids).then(() => {}, () => {});
  try { after(run); } catch { void run(); }
}
