// Family management: rename (owner), own profile (self), remove member (owner). Scope-only, like the rest of src/lib/data.
import type { Scope } from "./scope.ts";
import { cleanColor, cleanName, ValidationError } from "../validate.ts";

async function myRole(s: Scope): Promise<string | null> {
  const { rows } = await s.tx.query("select role from family_members where family_id = $1 and user_id = $2", [s.familyId, s.userId]);
  return rows[0] ? String(rows[0].role) : null;
}

/** Owner only; 1-60 chars. */
export async function renameFamily(s: Scope, name: unknown): Promise<string> {
  const clean = cleanName(name, "Family name", 60);
  if ((await myRole(s)) !== "owner") throw new ValidationError("Only the family owner can rename the family.");
  const r = await s.tx.query("update families set name = $2 where id = $1", [s.familyId, clean]);
  if (!r.rowCount) throw new ValidationError("Only the family owner can rename the family.");
  return clean;
}

/** Edits only the caller's own row: user_id is always s.userId, never an input. */
export async function updateMyProfile(s: Scope, input: { displayName: unknown; color: unknown }): Promise<void> {
  const name = cleanName(input.displayName, "Your name", 40);
  const color = cleanColor(input.color);
  const r = await s.tx.query("update family_members set display_name = $3, color = $4 where family_id = $1 and user_id = $2", [s.familyId, s.userId, name, color]);
  if (!r.rowCount) throw new ValidationError("Join or create a family first.");
}

/** Owner only, not themselves. Their tasks become Together (FK SET NULL); access ends with the row. */
export async function removeMember(s: Scope, userId: unknown): Promise<void> {
  if (typeof userId !== "string" || !userId || userId.length > 200) throw new ValidationError("Member not found.");
  if ((await myRole(s)) !== "owner") throw new ValidationError("Only the family owner can remove members.");
  if (userId === s.userId) throw new ValidationError("You can't remove yourself.");
  const r = await s.tx.query("delete from family_members where family_id = $1 and user_id = $2 and role <> 'owner'", [s.familyId, userId]);
  if (!r.rowCount) throw new ValidationError("Member not found.");
}
