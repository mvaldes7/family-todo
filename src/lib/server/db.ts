// Runtime pool for the restricted app_rw role. Never the owner connection.
import { Pool, type PoolClient } from "pg";
import { assertRestrictedRole, withUser, type Queryable } from "../../db/with-user.ts";

let pool: Pool | null = null;
let checked: Promise<void> | null = null;

export function getPool(): Pool {
  const url = process.env.APP_RW_URL;
  if (!url) throw new Error("APP_RW_URL is not set");
  if (!pool) {
    pool = new Pool({ connectionString: url, max: 5 });
    pool.on("error", () => {});
  }
  return pool;
}

async function ensureRestricted(client: PoolClient) {
  checked ??= assertRestrictedRole(client as unknown as Queryable).catch((e) => {
    checked = null;
    throw e;
  });
  return checked;
}

/** Run fn in one transaction as userId (sets app.user_id) on an app_rw connection. */
export async function runAsUser<T>(userId: string, fn: (tx: Queryable) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await ensureRestricted(client);
    return await withUser(client as unknown as Queryable, userId, fn);
  } finally {
    client.release();
  }
}

/** One transaction on app_rw with NO app.user_id (cron jobs). RLS still applies: only SECURITY DEFINER
 *  functions that explicitly allow a null user (app.claim_daily_summaries) can do anything useful here. */
export async function runAsSystem<T>(fn: (tx: Queryable) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  const db = client as unknown as Queryable;
  try {
    await ensureRestricted(client);
    await db.query("begin");
    try {
      await db.query("select set_config('app.user_id', '', true)");
      const out = await fn(db);
      await db.query("commit");
      return out;
    } catch (e) { await db.query("rollback"); throw e; }
  } finally {
    client.release();
  }
}
