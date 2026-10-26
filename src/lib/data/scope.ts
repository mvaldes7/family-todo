import type { Queryable } from "../../db/with-user.ts";

/**
 * A family-scoped data context. Only src/lib/server/data.ts builds one, from the signed-in
 * session (userId) and that user's membership row (familyId), inside withUser() so RLS applies.
 * Every query in src/lib/data also filters by ctx.familyId explicitly (defense in depth).
 */
export type Scope = { tx: Queryable; userId: string; familyId: string };
