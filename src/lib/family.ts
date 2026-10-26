// Family data access. Every function takes a transaction from withUser(), so RLS applies.
import { createHash, randomBytes } from "node:crypto";
import type { Queryable } from "../db/with-user.ts";
import { cleanColor, cleanName, isPlausibleToken, ValidationError } from "./validate.ts";

export type Membership = { familyId: string; familyName: string; timezone: string; displayName: string; color: string; role: "owner" | "member" };
export type Member = { userId: string; displayName: string; color: string; role: string };

export const hashToken = (token: string) => createHash("sha256").update(token, "utf8").digest("hex");
export const newInviteToken = () => randomBytes(32).toString("base64url");

export async function getMembership(tx: Queryable): Promise<Membership | null> {
  const { rows } = await tx.query(
    `select m.family_id, f.name, f.timezone, m.display_name, m.color, m.role
       from family_members m join families f on f.id = m.family_id
      where m.user_id = app.current_user_id()`,
  );
  const r = rows[0];
  return r
    ? { familyId: String(r.family_id), familyName: String(r.name), timezone: String(r.timezone), displayName: String(r.display_name), color: String(r.color), role: r.role as Membership["role"] }
    : null;
}

export async function listMembers(tx: Queryable): Promise<Member[]> {
  const { rows } = await tx.query("select user_id, display_name, color, role from family_members order by joined_at");
  return rows.map((r) => ({ userId: String(r.user_id), displayName: String(r.display_name), color: String(r.color), role: String(r.role) }));
}

export async function createFamily(tx: Queryable, input: { familyName: unknown; displayName: unknown; color: unknown }): Promise<string> {
  const { rows } = await tx.query("select app.create_family($1, $2, $3) as id", [
    cleanName(input.familyName, "Family name"),
    cleanName(input.displayName, "Your name"),
    cleanColor(input.color),
  ]);
  return String(rows[0].id);
}

/** Owner-only. Returns the raw token (shown once, in the link); only its hash is stored. */
export async function createInvite(tx: Queryable): Promise<string> {
  const me = await getMembership(tx);
  if (!me) throw new ValidationError("Join or create a family first.");
  if (me.role !== "owner") throw new ValidationError("Only the family owner can create invite links.");
  const token = newInviteToken();
  await tx.query("insert into invites (family_id, token_hash, created_by) values ($1, $2, app.current_user_id())", [me.familyId, hashToken(token)]);
  return token;
}

export async function acceptInvite(tx: Queryable, input: { token: unknown; displayName: unknown; color: unknown }): Promise<string> {
  if (!isPlausibleToken(input.token)) throw new ValidationError("This invite link is invalid, used, or expired.");
  try {
    const { rows } = await tx.query("select app.accept_invite($1, $2, $3) as id", [input.token, cleanName(input.displayName, "Your name"), cleanColor(input.color)]);
    return String(rows[0].id);
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === "22023") throw new ValidationError("This invite link is invalid, used, or expired.");
    if (code === "23505") throw new ValidationError("You're already in a family.");
    throw e;
  }
}
