// Per-task alerts data access. The member pref lives on family_members (own row, RLS members_update_self).
import type { Queryable } from "../../db/with-user.ts";
import type { Scope } from "./scope.ts";

export type AlertClaim = { taskId: string; familyId: string; userId: string; title: string; dueAt: Date; timeZone: string; slot: 1 | 2 };

export async function getTaskAlertsEnabled(s: Scope): Promise<boolean> {
  const { rows } = await s.tx.query(
    "select task_alerts_enabled from family_members where family_id = $1 and user_id = $2", [s.familyId, s.userId]);
  return rows[0]?.task_alerts_enabled !== false;
}

export async function setTaskAlertsEnabled(s: Scope, enabled: unknown): Promise<void> {
  await s.tx.query("update family_members set task_alerts_enabled = $3 where family_id = $1 and user_id = $2",
    [s.familyId, s.userId, enabled === true]);
}

/**
 * Atomically marks and returns alerts due in (now - windowMinutes, now] (SECURITY DEFINER; only callable with no
 * app.user_id set). Idempotent: an alert is returned by at most one call, ever, until its fire time changes.
 */
export async function claimTaskAlerts(tx: Queryable, now: Date, windowMinutes: number): Promise<AlertClaim[]> {
  const { rows } = await tx.query(
    "select task_id, family_id, user_id, title, due_at, time_zone, slot from app.claim_task_alerts($1, make_interval(mins => $2))",
    [now.toISOString(), windowMinutes]);
  return rows.map((r) => ({
    taskId: String(r.task_id), familyId: String(r.family_id), userId: String(r.user_id), title: String(r.title),
    dueAt: r.due_at as Date, timeZone: String(r.time_zone), slot: Number(r.slot) === 2 ? 2 : 1,
  }));
}
