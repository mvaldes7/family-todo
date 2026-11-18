// Tasks data access. Takes a Scope from withFamily(); never a raw connection.
import type { Scope } from "./scope.ts";
import { logEvent } from "./activity.ts";
import { makeCursor, parseCursor } from "../keyset-cursor.ts";
import { cleanRepeat, nextDueDate, type Repeat, type RepeatUnit } from "../recurrence.ts";
import { toLocalInputs } from "../task-color.ts";
import { cleanAlerts, type AlertCode } from "../task-alerts.ts";
import { cleanDue, cleanName, cleanOptionalColor, cleanText, isUuid, ValidationError } from "../validate.ts";

export type Task = {
  id: string; listId: string; listName: string; listEmoji: string; title: string; notes: string | null;
  assigneeId: string | null; color: string | null; dueAt: Date | null; important: boolean; isUrgent: boolean;
  completedAt: Date | null; completedBy: string | null; createdBy: string;
  repeat: Repeat; nextTaskId: string | null;
  alert: AlertCode | null; alert2: AlertCode | null;
  checklistDone: number; checklistTotal: number;
};

export type NewTask = {
  title: unknown; listId: unknown; assignee: unknown; dueDate?: unknown; dueTime?: unknown;
  important?: unknown; urgent?: unknown; notes?: unknown; color?: unknown;
  repeat?: unknown; repeatEvery?: unknown; repeatUnit?: unknown;
  alert?: unknown; alert2?: unknown;
};

/** cleanDue() output ("YYYY-MM-DDTHH:MM", 23:59 = date-only) -> the alert picker's view of it. */
const dueParts = (due: string | null) => (due ? { date: due.slice(0, 10), time: due.endsWith("T23:59") ? "" : due.slice(11) } : null);

// Checklist "x of y" for task rows (migration 0004).
const CHECKLIST_COUNTS = `(select count(*) filter (where c.done) from task_checklist_items c where c.family_id = t.family_id and c.task_id = t.id) as checklist_done,
       (select count(*) from task_checklist_items c where c.family_id = t.family_id and c.task_id = t.id) as checklist_total`;

const toTask = (r: Record<string, unknown>): Task => ({
  id: String(r.id), listId: String(r.list_id), listName: String(r.list_name), listEmoji: String(r.list_emoji),
  title: String(r.title), notes: (r.notes as string) ?? null, assigneeId: (r.assignee_id as string) ?? null,
  color: (r.color as string) ?? null, dueAt: (r.due_at as Date) ?? null, important: Boolean(r.important), isUrgent: Boolean(r.is_urgent),
  completedAt: (r.completed_at as Date) ?? null, completedBy: (r.completed_by as string) ?? null, createdBy: String(r.created_by),
  repeat: r.repeat_unit ? { unit: r.repeat_unit as RepeatUnit, every: Number(r.repeat_every) } : null,
  nextTaskId: (r.next_task_id as string) ?? null,
  alert: (r.alert as AlertCode) ?? null, alert2: (r.alert2 as AlertCode) ?? null,
  checklistDone: Number(r.checklist_done ?? 0), checklistTotal: Number(r.checklist_total ?? 0),
});

/** Open tasks plus tasks completed in the last 24h (so check-offs stay visible). Optionally one list. */
export async function getTasks(s: Scope, opts: { listId?: string } = {}): Promise<Task[]> {
  if (opts.listId !== undefined && !isUuid(opts.listId)) return [];
  const { rows } = await s.tx.query(
    `select t.*, l.name as list_name, l.emoji as list_emoji, ${CHECKLIST_COUNTS}
       from tasks t join lists l on l.id = t.list_id and l.family_id = t.family_id
      where t.family_id = $1 and ($2::uuid is null or t.list_id = $2)
        and (t.completed_at is null or t.completed_at > now() - interval '24 hours')
      order by (t.completed_at is not null), t.due_at nulls last, t.sort, t.created_at`,
    [s.familyId, opts.listId ?? null],
  );
  return rows.map(toTask);
}

/** Completed tasks, newest first (My Tasks "Done"). Capped; older history isn't shown. */
export async function getDoneTasks(s: Scope, limit = 200): Promise<Task[]> {
  const { rows } = await s.tx.query(
    `select t.*, l.name as list_name, l.emoji as list_emoji, ${CHECKLIST_COUNTS}
       from tasks t join lists l on l.id = t.list_id and l.family_id = t.family_id
      where t.family_id = $1 and t.completed_at is not null
      order by t.completed_at desc limit $2`,
    [s.familyId, Math.min(Math.max(1, Math.trunc(limit)), 500)],
  );
  return rows.map(toTask);
}

/** Older completed tasks on one list (not in the last-24h active window), newest first. */
export const LIST_DONE_PAGE_SIZE = 20;

export async function getListDoneHistory(
  s: Scope, opts: { listId: unknown; before?: unknown; limit?: number },
): Promise<{ tasks: Task[]; next: string | null; total: number }> {
  if (!isUuid(opts.listId)) return { tasks: [], next: null, total: 0 };
  const c = parseCursor(opts.before);
  const n = Math.min(Math.max(1, Math.trunc(opts.limit ?? LIST_DONE_PAGE_SIZE)), 100);
  const count = await s.tx.query(
    `select count(*)::int as n from tasks t
      where t.family_id = $1 and t.list_id = $2
        and t.completed_at is not null and t.completed_at <= now() - interval '24 hours'`,
    [s.familyId, opts.listId],
  );
  const total = Number(count.rows[0]?.n ?? 0);
  const { rows } = await s.tx.query(
    `select t.*, l.name as list_name, l.emoji as list_emoji, ${CHECKLIST_COUNTS}
       from tasks t join lists l on l.id = t.list_id and l.family_id = t.family_id
      where t.family_id = $1 and t.list_id = $2
        and t.completed_at is not null and t.completed_at <= now() - interval '24 hours'
        and ($3::timestamptz is null or (t.completed_at, t.id) < ($3::timestamptz, $4::uuid))
      order by t.completed_at desc, t.id desc limit $5`,
    [s.familyId, opts.listId, c?.at ?? null, c?.id ?? null, n + 1],
  );
  const tasks = rows.slice(0, n).map(toTask);
  const last = tasks[tasks.length - 1];
  return { tasks, next: rows.length > n && last?.completedAt ? makeCursor(last.completedAt, last.id) : null, total };
}

/** All open tasks (no 24h done window). */
export async function getOpenTasks(s: Scope): Promise<Task[]> {
  const { rows } = await s.tx.query(
    `select t.*, l.name as list_name, l.emoji as list_emoji, ${CHECKLIST_COUNTS}
       from tasks t join lists l on l.id = t.list_id and l.family_id = t.family_id
      where t.family_id = $1 and t.completed_at is null
      order by t.due_at nulls last, t.sort, t.created_at`,
    [s.familyId],
  );
  return rows.map(toTask);
}

/** "together" (or empty) -> null; otherwise must be a member of this family. */
async function resolveAssignee(s: Scope, raw: unknown): Promise<string | null> {
  if (raw == null || raw === "" || raw === "together") return null;
  const { rows } = await s.tx.query("select 1 from family_members where family_id = $1 and user_id = $2", [s.familyId, raw]);
  if (!rows.length) throw new ValidationError("Pick who it's for.");
  return String(raw);
}

/** Checkbox / boolean form value -> boolean. */
const flag = (v: unknown) => v === true || v === "on" || v === "true";

export async function createTask(s: Scope, input: NewTask): Promise<string> {
  const title = cleanName(input.title, "Title", 200);
  if (!isUuid(input.listId)) throw new ValidationError("Pick a list.");
  const { rows: l } = await s.tx.query("select 1 from lists where family_id = $1 and id = $2", [s.familyId, input.listId]);
  if (!l.length) throw new ValidationError("Pick a list.");
  const assignee = await resolveAssignee(s, input.assignee);
  const due = cleanDue(input.dueDate, input.dueTime);
  const rep = cleanRepeat(input.repeat, input.repeatEvery, input.repeatUnit);
  const al = cleanAlerts(input.alert, input.alert2, dueParts(due));
  const { rows } = await s.tx.query(
    `insert into tasks (family_id, list_id, title, notes, assignee_id, color, due_at, important, sort, created_by, repeat_unit, repeat_every, is_urgent, alert, alert2)
     values ($1, $2, $3, $4, $5, $6,
             $7::timestamp at time zone (select timezone from families where id = $1),
             $8, coalesce((select max(sort) + 1 from tasks where family_id = $1 and list_id = $2), 0), $9, $10, $11, $12, $13, $14)
     returning id`,
    [s.familyId, input.listId, title, cleanText(input.notes, "Notes", 2000), assignee, cleanOptionalColor(input.color),
     due, flag(input.important), s.userId,
     rep?.unit ?? null, rep?.every ?? 1, flag(input.urgent), al.alert, al.alert2],
  );
  const newId = String(rows[0].id);
  const { rows: ln } = await s.tx.query("select name from lists where family_id = $1 and id = $2", [s.familyId, input.listId]);
  await logEvent(s, "task_created", { taskId: newId, taskTitle: title, meta: { list: String(ln[0]?.name ?? ""), to: assignee } });
  return newId;
}

/**
 * Complete / reopen. Completing a repeating task (open -> done) also creates the next occurrence,
 * once: next_task_id records it, so reopen + re-complete doesn't duplicate. Returns the new id, if any.
 */
export async function setTaskDone(s: Scope, id: unknown, done: boolean): Promise<string | null> {
  if (!isUuid(id)) throw new ValidationError("Task not found.");
  if (!done) {
    // Only the done -> open transition is logged; reopening an open task is a no-op.
    const { rows: u } = await s.tx.query(
      `update tasks set completed_at = null, completed_by = null, updated_at = now()
        where id = $2 and family_id = $1 and completed_at is not null returning title, next_task_id`,
      [s.familyId, id],
    );
    if (u.length) {
      await logEvent(s, "task_uncompleted", { taskId: id, taskTitle: String(u[0].title) });
      if (u[0].next_task_id) await retractSpawned(s, id, String(u[0].next_task_id));
      return null;
    }
    const { rows: ex } = await s.tx.query("select 1 from tasks where id = $2 and family_id = $1", [s.familyId, id]);
    if (!ex.length) throw new ValidationError("Task not found.");
    return null;
  }
  // Only the open -> done transition (row-locked) may spawn; re-completing a done task is a no-op.
  const { rows } = await s.tx.query(
    `update tasks set completed_at = now(), completed_by = $3, updated_at = now()
      where id = $2 and family_id = $1 and completed_at is null returning *`,
    [s.familyId, id, s.userId],
  );
  if (!rows.length) {
    const { rows: ex } = await s.tx.query("select 1 from tasks where id = $2 and family_id = $1", [s.familyId, id]);
    if (!ex.length) throw new ValidationError("Task not found.");
    return null;
  }
  const t = rows[0];
  await logEvent(s, "task_completed", { taskId: id, taskTitle: String(t.title) });
  if (!t.repeat_unit || t.next_task_id) return null;
  const { rows: f } = await s.tx.query("select timezone from families where id = $1", [s.familyId]);
  const tz = String(f[0].timezone);
  const cur = toLocalInputs((t.due_at as Date) ?? null, tz);
  const today = toLocalInputs(new Date(), tz).date || new Date().toISOString().slice(0, 10);
  const nextDate = nextDueDate(cur.date || null, { unit: t.repeat_unit as RepeatUnit, every: Number(t.repeat_every) }, today);
  const { rows: n } = await s.tx.query(
    `insert into tasks (family_id, list_id, title, notes, assignee_id, color, due_at, important, sort, created_by, repeat_unit, repeat_every, is_urgent, alert, alert2)
     values ($1, $2, $3, $4, $5, $6, $7::timestamp at time zone $8, $9, $10, $11, $12, $13, $14, $15, $16) returning id`,
    [s.familyId, t.list_id, t.title, t.notes, t.assignee_id, t.color, `${nextDate}T${cur.time || "23:59"}`, tz,
     t.important, t.sort, s.userId, t.repeat_unit, t.repeat_every, Boolean(t.is_urgent), t.alert ?? null, t.alert2 ?? null],
  );
  const nextId = String(n[0].id);
  // Carry the checklist over, all unchecked.
  await s.tx.query(
    `insert into task_checklist_items (family_id, task_id, title, sort)
     select family_id, $3, title, sort from task_checklist_items where family_id = $1 and task_id = $2`,
    [s.familyId, id, nextId],
  );
  await s.tx.query("update tasks set next_task_id = $3 where id = $2 and family_id = $1", [s.familyId, id, nextId]);
  return nextId;
}

/**
 * Reopening a repeating task: remove the next occurrence it spawned, but only while that occurrence is still
 * exactly as spawned: open, never edited (updated_at = created_at), no comments, no activity of its own, no
 * spawned child, and a checklist that is still the parent's carried-over copy, all unchecked. Anything else
 * means someone used it, so it's kept (and next_task_id stays set, so re-completing won't make a third copy).
 * Clearing next_task_id after the delete lets re-completing spawn a fresh occurrence.
 */
async function retractSpawned(s: Scope, parentId: string, nextId: string): Promise<boolean> {
  const { rows } = await s.tx.query(
    `select 1 from tasks n
      where n.family_id = $1 and n.id = $2 for update`,
    [s.familyId, nextId],
  );
  if (!rows.length) return false;
  const { rows: ok } = await s.tx.query(
    `select 1 from tasks n
      where n.family_id = $1 and n.id = $2
        and n.completed_at is null and n.next_task_id is null and n.updated_at = n.created_at
        and not exists (select 1 from task_comments c where c.family_id = $1 and c.task_id = n.id)
        and not exists (select 1 from activity_events e where e.family_id = $1 and e.task_id = n.id)
        and not exists (select 1 from task_checklist_items c where c.family_id = $1 and c.task_id = n.id and c.done)
        and (select coalesce(array_agg(c.title || chr(31) || c.sort order by c.sort, c.title), '{}') from task_checklist_items c where c.family_id = $1 and c.task_id = n.id)
          = (select coalesce(array_agg(c.title || chr(31) || c.sort order by c.sort, c.title), '{}') from task_checklist_items c where c.family_id = $1 and c.task_id = $3)`,
    [s.familyId, nextId, parentId],
  );
  if (!ok.length) return false;
  await s.tx.query("delete from tasks where family_id = $1 and id = $2", [s.familyId, nextId]);
  await s.tx.query("update tasks set next_task_id = null where family_id = $1 and id = $2", [s.familyId, parentId]);
  return true;
}

export type Group = { key: string; label: string; color: string | null; tasks: Task[]; left: number };

/** Today-screen grouping: one group per member (in member order), then Together. Empty groups dropped. */
export function groupByAssignee(tasks: Task[], members: { userId: string; displayName: string; color: string }[]): Group[] {
  const groups: Group[] = [
    ...members.map((m) => ({ key: m.userId, label: m.displayName, color: m.color, tasks: [] as Task[], left: 0 })),
    { key: "together", label: "Together", color: null, tasks: [], left: 0 },
  ];
  const byKey = new Map(groups.map((g) => [g.key, g]));
  for (const t of tasks) {
    const g = byKey.get(t.assigneeId ?? "together") ?? byKey.get("together")!;
    g.tasks.push(t);
    if (!t.completedAt) g.left++;
  }
  return groups.filter((g) => g.tasks.length);
}

export async function getTask(s: Scope, id: unknown): Promise<Task | null> {
  if (!isUuid(id)) return null;
  const { rows } = await s.tx.query(
    `select t.*, l.name as list_name, l.emoji as list_emoji, ${CHECKLIST_COUNTS}
       from tasks t join lists l on l.id = t.list_id and l.family_id = t.family_id
      where t.family_id = $1 and t.id = $2`,
    [s.familyId, id],
  );
  return rows[0] ? toTask(rows[0]) : null;
}

/** Full edit from the detail screen. Completion is changed only via setTaskDone. */
export async function updateTask(s: Scope, id: unknown, input: NewTask): Promise<void> {
  if (!isUuid(id)) throw new ValidationError("Task not found.");
  const title = cleanName(input.title, "Title", 200);
  if (!isUuid(input.listId)) throw new ValidationError("Pick a list.");
  const { rows: l } = await s.tx.query("select 1 from lists where family_id = $1 and id = $2", [s.familyId, input.listId]);
  if (!l.length) throw new ValidationError("Pick a list.");
  const assignee = await resolveAssignee(s, input.assignee);
  const due = cleanDue(input.dueDate, input.dueTime);
  const rep = cleanRepeat(input.repeat, input.repeatEvery, input.repeatUnit);
  const al = cleanAlerts(input.alert, input.alert2, dueParts(due));
  const { rows: prev } = await s.tx.query("select assignee_id from tasks where id = $2 and family_id = $1 for update", [s.familyId, id]);
  // The tasks_alert_times trigger recomputes alert_at/alert2_at and clears sent_at when a fire time changes.
  const r = await s.tx.query(
    `update tasks set title = $3, notes = $4, assignee_id = $5, color = $6, list_id = $7,
            due_at = $8::timestamp at time zone (select timezone from families where id = $1),
            important = $9, repeat_unit = $10, repeat_every = $11, is_urgent = $12, alert = $13, alert2 = $14, updated_at = now()
      where id = $2 and family_id = $1`,
    [s.familyId, id, title, cleanText(input.notes, "Notes", 2000), assignee, cleanOptionalColor(input.color), input.listId, due,
     flag(input.important), rep?.unit ?? null, rep?.every ?? 1, flag(input.urgent), al.alert, al.alert2],
  );
  if (!r.rowCount) throw new ValidationError("Task not found.");
  const from = (prev[0]?.assignee_id as string) ?? null;
  if (from !== assignee) await logEvent(s, "task_reassigned", { taskId: id, taskTitle: title, meta: { from, to: assignee } });
}

/** Title-only edit (detail title saved on blur/Enter) so other unsaved detail fields aren't submitted with it. */
export async function renameTask(s: Scope, id: unknown, input: unknown): Promise<void> {
  if (!isUuid(id)) throw new ValidationError("Task not found.");
  const title = cleanName(input, "Title", 200);
  const r = await s.tx.query("update tasks set title = $3, updated_at = now() where id = $2 and family_id = $1", [s.familyId, id, title]);
  if (!r.rowCount) throw new ValidationError("Task not found.");
}

export async function deleteTask(s: Scope, id: unknown): Promise<void> {
  if (!isUuid(id)) throw new ValidationError("Task not found.");
  const { rows } = await s.tx.query("select title from tasks where id = $2 and family_id = $1", [s.familyId, id]);
  if (!rows.length) throw new ValidationError("Task not found.");
  // Logged first; the delete then nulls this event's task_id (FK SET NULL), keeping the title snapshot.
  await logEvent(s, "task_deleted", { taskId: id, taskTitle: String(rows[0].title) });
  const r = await s.tx.query("delete from tasks where id = $2 and family_id = $1", [s.familyId, id]);
  if (!r.rowCount) throw new ValidationError("Task not found.");
}
