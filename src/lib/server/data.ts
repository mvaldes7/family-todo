import "server-only";
// The only entry point from app code to the database. Identity always comes from the session:
// callers can't pass a user id or family id in. Raw connections (pg, ./db) are lint-banned elsewhere.
import type { Queryable } from "../../db/with-user.ts";
import type { Scope } from "../data/scope.ts";
import { getMembership, type Membership } from "../family.ts";
import { getSessionUser, type SessionUser } from "./auth.ts";
import { syncAlertGateLater } from "./alert-gate.ts";
import { runAsUser } from "./db.ts";

export class NotSignedInError extends Error {}
export class NoFamilyError extends Error {}

/** Signed-in user, not yet necessarily in a family (onboarding, invites). */
export async function withSessionUser<T>(fn: (tx: Queryable, user: SessionUser) => Promise<T>): Promise<T> {
  const user = await getSessionUser();
  if (!user) throw new NotSignedInError("Sign in first.");
  return runAsUser(user.id, (tx) => fn(tx, user));
}

async function inFamily<T>(fn: (scope: Scope, membership: Membership) => Promise<T>, after: (ids: { userId: string; familyId: string }) => void): Promise<T> {
  const seen: { ids?: { userId: string; familyId: string } } = {};
  const out = await withSessionUser(async (tx, user) => {
    const m = await getMembership(tx);
    if (!m) throw new NoFamilyError("Join or create a family first.");
    seen.ids = { userId: user.id, familyId: m.familyId };
    return fn({ tx, userId: user.id, familyId: m.familyId }, m);
  });
  // Only after the transaction committed.
  if (seen.ids) after(seen.ids);
  return out;
}

/** Family-scoped work: familyId is the session user's own membership, inside one RLS transaction. */
export async function withFamily<T>(fn: (scope: Scope, membership: Membership) => Promise<T>): Promise<T> {
  // Throttled self-heal/seed of the alert gate while the DB is already awake for this request (no extra wakeups).
  return inFamily(fn, (ids) => syncAlertGateLater(ids, { opportunistic: true }));
}

/** Family-scoped write that can change alert fire times: always re-syncs the alert gate after commit. */
export async function withFamilyAlertWrite<T>(fn: (scope: Scope, membership: Membership) => Promise<T>): Promise<T> {
  return inFamily(fn, (ids) => syncAlertGateLater(ids));
}
