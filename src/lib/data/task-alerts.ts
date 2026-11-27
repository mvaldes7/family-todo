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

/** True when s.userId is (still) a member of s.familyId. Read under RLS as that user. */
export async function isFamilyMember(s: Scope): Promise<boolean> {
  const { rows } = await s.tx.query("select 1 from family_members where family_id = $1 and user_id = $2", [s.familyId, s.userId]);
  return rows.length > 0;
}

/**
 * Upcoming unsent fire times (epoch ms) for the family's open tasks whose recipient (assignee, else creator) has
 * alerts on, after `after`, soonest first. A superset of what the claim will send (device checks happen at send
 * time), so the gate may wake the app for an alert that turns out to have no device, never the other way round.
 */
export async function getFamilyAlertTimes(s: Scope, after: Date, limit: number): Promise<number[]> {
  const { rows } = await s.tx.query(
    `select (extract(epoch from x.fire_at) * 1000)::bigint as ms
       from (select t.alert_at as fire_at, coalesce(t.assignee_id, t.created_by) as rcpt from tasks t
              where t.family_id = $1 and t.completed_at is null and t.alert_sent_at is null and t.alert_at > $2
             union all
             select t.alert2_at, coalesce(t.assignee_id, t.created_by) from tasks t
              where t.family_id = $1 and t.completed_at is null and t.alert2_sent_at is null and t.alert2_at > $2) x
      where exists (select 1 from family_members m where m.family_id = $1 and m.user_id = x.rcpt and m.task_alerts_enabled)
      group by x.fire_at order by x.fire_at limit $3`,
    [s.familyId, after.toISOString(), limit]);
  return rows.map((r) => Number(r.ms));
}
