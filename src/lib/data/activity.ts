// Activity feed. Events are written in the same transaction as the action (same Scope/tx).
import type { Scope } from "./scope.ts";
import { makeCursor, parseCursor } from "../keyset-cursor.ts";

export { makeCursor, parseCursor };

export type ActivityType =
  | "task_created" | "task_completed" | "task_uncompleted" | "task_reassigned" | "task_deleted"
  | "list_created" | "comment_posted" | "checklist_checked";

/** meta holds display-only facts (names, ids, short excerpts); never tokens, emails or secrets. */
export type ActivityMeta = Record<string, string | null>;

export type ActivityEvent = {
  id: string; actorId: string; type: ActivityType; taskId: string | null; taskTitle: string | null;
  taskExists: boolean; meta: ActivityMeta; createdAt: Date;
};

export async function logEvent(
  s: Scope, type: ActivityType, opts: { taskId?: string | null; taskTitle?: string | null; meta?: ActivityMeta } = {},
): Promise<void> {
  await s.tx.query(
    "insert into activity_events (family_id, actor_id, type, task_id, task_title, meta) values ($1, $2, $3, $4, $5, $6::jsonb)",
    [s.familyId, s.userId, type, opts.taskId ?? null, opts.taskTitle?.slice(0, 200) ?? null, JSON.stringify(opts.meta ?? {})],
  );
}

export const PAGE_SIZE = 50;

/** Newest first, PAGE_SIZE per page; next = cursor for older events (null at the end). */
export async function getActivity(s: Scope, before?: unknown, limit = PAGE_SIZE): Promise<{ events: ActivityEvent[]; next: string | null }> {
  const c = parseCursor(before);
  const n = Math.min(Math.max(1, Math.trunc(limit)), 100);
  const { rows } = await s.tx.query(
    `select e.*, (t.id is not null) as task_exists
       from activity_events e left join tasks t on t.family_id = e.family_id and t.id = e.task_id
      where e.family_id = $1 and ($2::timestamptz is null or (e.created_at, e.id) < ($2::timestamptz, $3::uuid))
      order by e.created_at desc, e.id desc limit $4`,
    [s.familyId, c?.at ?? null, c?.id ?? null, n + 1],
  );
  const events = rows.slice(0, n).map((r) => ({
    id: String(r.id), actorId: String(r.actor_id), type: r.type as ActivityType, taskId: (r.task_id as string) ?? null,
    taskTitle: (r.task_title as string) ?? null, taskExists: Boolean(r.task_exists), meta: (r.meta as ActivityMeta) ?? {},
    createdAt: r.created_at as Date,
  }));
  return { events, next: rows.length > n ? makeCursor(events[events.length - 1].createdAt, events[events.length - 1].id) : null };
}
