// Every family-data query runs inside withUser(): one transaction with app.user_id set,
// on a connection that must belong to the restricted app_rw role (RLS enforced).
export type Queryable = {
  query: (text: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[]; rowCount?: number | null }>;
};

export class OwnerConnectionError extends Error {}

/** Throws if the connection's role could bypass RLS (superuser, BYPASSRLS, or table owner). */
export async function assertRestrictedRole(db: Queryable): Promise<void> {
  const { rows } = await db.query(
    `select r.rolname, r.rolsuper, r.rolbypassrls,
            exists (select 1 from pg_tables t
                    where t.schemaname = 'public' and t.tablename = 'families'
                      and t.tableowner = current_user) as owns_tables
       from pg_roles r where r.rolname = current_user`,
  );
  const r = rows[0];
  if (!r || r.rolsuper || r.rolbypassrls || r.owns_tables) {
    throw new OwnerConnectionError(
      `App must connect as app_rw (APP_RW_URL), not ${String(r?.rolname)}: this role bypasses row-level security.`,
    );
  }
}

export async function withUser<T>(db: Queryable, userId: string, fn: (tx: Queryable) => Promise<T>): Promise<T> {
  if (!userId) throw new Error("withUser: userId required");
  await db.query("begin");
  try {
    await db.query("select set_config('app.user_id', $1, true)", [userId]);
    const out = await fn(db);
    await db.query("commit");
    return out;
  } catch (e) {
    await db.query("rollback");
    throw e;
  }
}
