// Daily summary data access. Per-user prefs live on family_members (own row, RLS members_update_self).
import type { Queryable } from "../../db/with-user.ts";
import type { Scope } from "./scope.ts";
import type { PushTarget } from "./push.ts";
import { isValidTimeZone } from "../daily-summary.ts";
import { ValidationError } from "../validate.ts";

export type SummaryPrefs = { enabled: boolean; timeZone: string };
export type Claim = { userId: string; familyId: string; timeZone: string; localDate: string };

export async function getSummaryPrefs(s: Scope): Promise<SummaryPrefs> {
  const { rows } = await s.tx.query(
    "select daily_summary_enabled, time_zone from family_members where family_id = $1 and user_id = $2", [s.familyId, s.userId]);
  return { enabled: rows[0]?.daily_summary_enabled !== false, timeZone: String(rows[0]?.time_zone ?? "America/Los_Angeles") };
}

export async function setSummaryPrefs(s: Scope, p: { enabled: unknown; timeZone: unknown }): Promise<void> {
  if (!isValidTimeZone(p.timeZone)) throw new ValidationError("Pick a time zone.");
  await s.tx.query(
    "update family_members set daily_summary_enabled = $3, time_zone = $4 where family_id = $1 and user_id = $2",
    [s.familyId, s.userId, p.enabled === true, p.timeZone]);
}

/** The caller's own devices (RLS: own rows only). */
export async function getOwnPushTargets(s: Scope): Promise<PushTarget[]> {
  const { rows } = await s.tx.query(
    "select user_id, endpoint, p256dh, auth, hide_details from push_subscriptions where user_id = $1 and family_id = $2", [s.userId, s.familyId]);
  return rows.map((r) => ({ userId: String(r.user_id), endpoint: String(r.endpoint), p256dh: String(r.p256dh), auth: String(r.auth), hideDetails: r.hide_details === true }));
}

/**
 * Atomically marks and returns members due now (SECURITY DEFINER; only callable with no app.user_id set).
 * Idempotent: a second call for the same local date returns nothing for that member.
 */
export async function claimDailySummaries(tx: Queryable, now: Date): Promise<Claim[]> {
  const { rows } = await tx.query("select user_id, family_id, time_zone, local_date::text as local_date from app.claim_daily_summaries($1)", [now.toISOString()]);
  return rows.map((r) => ({ userId: String(r.user_id), familyId: String(r.family_id), timeZone: String(r.time_zone), localDate: String(r.local_date) }));
}
