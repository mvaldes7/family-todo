// Tasks data access. Takes a Scope from withFamily(); never a raw connection.
import type { Scope } from "./scope.ts";
import { cleanDue, cleanName, cleanOptionalColor, cleanText, isUuid, ValidationError } from "../validate.ts";

export type Task = {
  id: string; listId: string; listName: string; listEmoji: string; title: string; notes: string | null;
  assigneeId: string | null; color: string | null; dueAt: Date | null; important: boolean;
  completedAt: Date | null; completedBy: string | null; createdBy: string;
};

export type NewTask = {
  title: unknown; listId: unknown; assignee: unknown; dueDate?: unknown; dueTime?: unknown;
  important?: unknown; notes?: unknown; color?: unknown;
};

const toTask = (r: Record<string, unknown>): Task => ({
  id: String(r.id), listId: String(r.list_id), listName: String(r.list_name), listEmoji: String(r.list_emoji),
  title: String(r.title), notes: (r.notes as string) ?? null, assigneeId: (r.assignee_id as string) ?? null,
  color: (r.color as string) ?? null, dueAt: (r.due_at as Date) ?? null, important: Boolean(r.important),
  completedAt: (r.completed_at as Date) ?? null, completedBy: (r.completed_by as string) ?? null, createdBy: String(r.created_by),
});

/** Open tasks plus tasks completed in the last 24h (so check-offs stay visible). Optionally one list. */
export async function getTasks(s: Scope, opts: { listId?: string } = {}): Promise<Task[]> {
  if (opts.listId !== undefined && !isUuid(opts.listId)) return [];
  const { rows } = await s.tx.query(
    `select t.*, l.name as list_name, l.emoji as list_emoji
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
    `select t.*, l.name as list_name, l.emoji as list_emoji
       from tasks t join lists l on l.id = t.list_id and l.family_id = t.family_id
      where t.family_id = $1 and t.completed_at is not null
      order by t.completed_at desc limit $2`,
    [s.familyId, Math.min(Math.max(1, Math.trunc(limit)), 500)],
  );
  return rows.map(toTask);
}

/** All open tasks (no 24h done window). */
export async function getOpenTasks(s: Scope): Promise<Task[]> {
  const { rows } = await s.tx.query(
    `select t.*, l.name as list_name, l.emoji as list_emoji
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

export async function createTask(s: Scope, input: NewTask): Promise<string> {
  const title = cleanName(input.title, "Title", 200);
  if (!isUuid(input.listId)) throw new ValidationError("Pick a list.");
  const { rows: l } = await s.tx.query("select 1 from lists where family_id = $1 and id = $2", [s.familyId, input.listId]);
  if (!l.length) throw new ValidationError("Pick a list.");
  const assignee = await resolveAssignee(s, input.assignee);
  const due = cleanDue(input.dueDate, input.dueTime);
  const { rows } = await s.tx.query(
    `insert into tasks (family_id, list_id, title, notes, assignee_id, color, due_at, important, sort, created_by)
     values ($1, $2, $3, $4, $5, $6,
             $7::timestamp at time zone (select timezone from families where id = $1),
             $8, coalesce((select max(sort) + 1 from tasks where family_id = $1 and list_id = $2), 0), $9)
     returning id`,
    [s.familyId, input.listId, title, cleanText(input.notes, "Notes", 2000), assignee, cleanOptionalColor(input.color),
     due, input.important === true || input.important === "on" || input.important === "true", s.userId],
  );
  return String(rows[0].id);
}

export async function setTaskDone(s: Scope, id: unknown, done: boolean): Promise<void> {
  if (!isUuid(id)) throw new ValidationError("Task not found.");
  const r = (await s.tx.query(
    done
      ? "update tasks set completed_at = now(), completed_by = $3, updated_at = now() where id = $2 and family_id = $1"
      : "update tasks set completed_at = null, completed_by = null, updated_at = now() where id = $2 and family_id = $1",
    done ? [s.familyId, id, s.userId] : [s.familyId, id],
  ));
  if (!r.rowCount) throw new ValidationError("Task not found.");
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
    `select t.*, l.name as list_name, l.emoji as list_emoji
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
  const r = await s.tx.query(
    `update tasks set title = $3, notes = $4, assignee_id = $5, color = $6, list_id = $7,
            due_at = $8::timestamp at time zone (select timezone from families where id = $1),
            important = $9, updated_at = now()
      where id = $2 and family_id = $1`,
    [s.familyId, id, title, cleanText(input.notes, "Notes", 2000), assignee, cleanOptionalColor(input.color), input.listId, due,
     input.important === true || input.important === "on" || input.important === "true"],
  );
  if (!r.rowCount) throw new ValidationError("Task not found.");
}

export async function deleteTask(s: Scope, id: unknown): Promise<void> {
  if (!isUuid(id)) throw new ValidationError("Task not found.");
  const r = await s.tx.query("delete from tasks where id = $2 and family_id = $1", [s.familyId, id]);
  if (!r.rowCount) throw new ValidationError("Task not found.");
}
