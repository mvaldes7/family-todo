// Web Push subscriptions for the session user's own devices. RLS: own rows only.
import type { Scope } from "./scope.ts";
import { ValidationError } from "../validate.ts";

export type SubscriptionInput = { endpoint: unknown; p256dh: unknown; auth: unknown; userAgent?: unknown };

const str = (v: unknown, max: number) => (typeof v === "string" && v.length > 0 && v.length <= max ? v : null);

export function cleanSubscription(input: SubscriptionInput) {
  const endpoint = str(input.endpoint, 2048), p256dh = str(input.p256dh, 256), auth = str(input.auth, 64);
  if (!endpoint || !/^https:\/\//.test(endpoint) || !p256dh || !auth) throw new ValidationError("Invalid push subscription.");
  const ua = typeof input.userAgent === "string" ? input.userAgent.slice(0, 512) : null;
  return { endpoint, p256dh, auth, userAgent: ua };
}

/** Save this device. An endpoint previously held by another family member (shared device) moves to the caller. */
export async function savePushSubscription(s: Scope, input: SubscriptionInput): Promise<void> {
  const c = cleanSubscription(input);
  await s.tx.query("select app.forget_push_endpoint($1)", [c.endpoint]);
  await s.tx.query(
    "insert into push_subscriptions (user_id, family_id, endpoint, p256dh, auth, user_agent) values ($1, $2, $3, $4, $5, $6)",
    [s.userId, s.familyId, c.endpoint, c.p256dh, c.auth, c.userAgent],
  );
}

export async function deletePushSubscription(s: Scope, endpoint: unknown): Promise<void> {
  if (typeof endpoint !== "string") return;
  await s.tx.query("delete from push_subscriptions where user_id = $1 and endpoint = $2", [s.userId, endpoint]);
}

export type PushTarget = { userId: string; endpoint: string; p256dh: string; auth: string; hideDetails: boolean };

/** Other members' devices in the caller's family (SECURITY DEFINER function; never the caller's own). */
export async function getPushTargets(s: Scope, userIds: string[]): Promise<PushTarget[]> {
  if (!userIds.length) return [];
  const { rows } = await s.tx.query("select * from app.push_targets($1, $2)", [s.familyId, userIds]);
  return rows.map((r) => ({ userId: String(r.user_id), endpoint: String(r.endpoint), p256dh: String(r.p256dh), auth: String(r.auth), hideDetails: r.hide_details === true }));
}

export async function forgetPushEndpoint(s: Scope, endpoint: string): Promise<void> {
  await s.tx.query("select app.forget_push_endpoint($1)", [endpoint]);
}

/** This device's lock-screen privacy setting; null if the endpoint isn't one of the caller's subscriptions. */
export async function getPushHideDetails(s: Scope, endpoint: unknown): Promise<boolean | null> {
  if (typeof endpoint !== "string") return null;
  const { rows } = await s.tx.query("select hide_details from push_subscriptions where user_id = $1 and endpoint = $2", [s.userId, endpoint]);
  return rows.length ? rows[0].hide_details === true : null;
}

/** Set lock-screen privacy on one of the caller's own devices (RLS + column grant: only hide_details, own rows). */
export async function setPushHideDetails(s: Scope, endpoint: unknown, hide: boolean): Promise<void> {
  if (typeof endpoint !== "string") throw new ValidationError("Turn on notifications on this device first.");
  const r = await s.tx.query("update push_subscriptions set hide_details = $3 where user_id = $1 and endpoint = $2", [s.userId, endpoint, hide]);
  if (!r.rowCount) throw new ValidationError("Turn on notifications on this device first.");
}
