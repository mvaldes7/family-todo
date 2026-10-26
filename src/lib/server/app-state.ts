import "server-only";
import { cache } from "react";
import { isAuthConfigured } from "../config.ts";
import { getMembership, type Membership } from "../family.ts";
import { getSessionUser, type SessionUser } from "./auth.ts";
import { runAsUser } from "./db.ts";

export type AppState =
  | { kind: "not-configured" }
  | { kind: "signed-out" }
  | { kind: "db-unavailable"; user: SessionUser }
  | { kind: "no-family"; user: SessionUser }
  | { kind: "ready"; user: SessionUser; membership: Membership };

/** Never throws: an unmigrated or unreachable DB degrades to a message instead of a 500. */
export const getAppState = cache(async function getAppState(): Promise<AppState> {
  if (!isAuthConfigured()) return { kind: "not-configured" };
  let user: SessionUser | null;
  try {
    user = await getSessionUser();
  } catch (e) {
    console.error("session lookup failed", e);
    return { kind: "signed-out" };
  }
  if (!user) return { kind: "signed-out" };
  try {
    const membership = await runAsUser(user.id, getMembership);
    return membership ? { kind: "ready", user, membership } : { kind: "no-family", user };
  } catch (e) {
    console.error("membership lookup failed", e);
    return { kind: "db-unavailable", user };
  }
});
