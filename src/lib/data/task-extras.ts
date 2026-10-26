// Checklist items and comments for one task. Takes a Scope from withFamily(); never a raw connection.
import type { Scope } from "./scope.ts";
import { cleanComment, cleanItemTitle, moveItem } from "../checklist.ts";
import { logEvent } from "./activity.ts";
import { excerpt } from "../activity-text.ts";
import { isUuid, ValidationError } from "../validate.ts";

export type ChecklistItem = { id: string; title: string; done: boolean; sort: number };
export type Comment = { id: string; authorId: string; body: string; createdAt: Date };

/** The task must exist in this family (else "Task not found."). */
async function ownTask(s: Scope, taskId: unknown): Promise<string> {
  if (!isUuid(taskId)) throw new ValidationError("Task not found.");
  const { rows } = await s.tx.query("select 1 from tasks where family_id = $1 and id = $2", [s.familyId, taskId]);
  if (!rows.length) throw new ValidationError("Task not found.");
  return taskId;
}

export async function getChecklist(s: Scope, taskId: unknown): Promise<ChecklistItem[]> {
  if (!isUuid(taskId)) return [];
  const { rows } = await s.tx.query(
    "select id, title, done, sort from task_checklist_items where family_id = $1 and task_id = $2 order by sort, created_at, id",
    [s.familyId, taskId],
  );
  return rows.map((r) => ({ id: String(r.id), title: String(r.title), done: Boolean(r.done), sort: Number(r.sort) }));
}

export async function addChecklistItem(s: Scope, taskId: unknown, title: unknown): Promise<string> {
  const t = await ownTask(s, taskId);
  const clean = cleanItemTitle(title);
  const { rows: c } = await s.tx.query("select count(*)::int n from task_checklist_items where family_id = $1 and task_id = $2", [s.familyId, t]);
  if (Number(c[0].n) >= 50) throw new ValidationError("A checklist can have at most 50 items.");
  const { rows } = await s.tx.query(
    `insert into task_checklist_items (family_id, task_id, title, sort)
     values ($1, $2, $3, coalesce((select max(sort) + 1 from task_checklist_items where family_id = $1 and task_id = $2), 0))
     returning id`,
    [s.familyId, t, clean],
  );
  return String(rows[0].id);
}

async function updateItem(s: Scope, id: unknown, set: string, args: unknown[]): Promise<void> {
  if (!isUuid(id)) throw new ValidationError("Item not found.");
  const r = await s.tx.query(`update task_checklist_items set ${set} where family_id = $1 and id = $2`, [s.familyId, id, ...args]);
  if (!r.rowCount) throw new ValidationError("Item not found.");
}

/** Check/uncheck. Only the unchecked -> checked transition is logged. */
export async function setChecklistItemDone(s: Scope, id: unknown, done: boolean): Promise<void> {
  if (!isUuid(id)) throw new ValidationError("Item not found.");
  const { rows } = await s.tx.query(
    `select c.task_id, c.title, c.done, t.title as task_title
       from task_checklist_items c join tasks t on t.family_id = c.family_id and t.id = c.task_id
      where c.family_id = $1 and c.id = $2 for update of c`,
    [s.familyId, id],
  );
  if (!rows.length) throw new ValidationError("Item not found.");
  const r = rows[0];
  await s.tx.query("update task_checklist_items set done = $3 where family_id = $1 and id = $2", [s.familyId, id, done]);
  if (done && !r.done) await logEvent(s, "checklist_checked", { taskId: String(r.task_id), taskTitle: String(r.task_title), meta: { item: String(r.title) } });
}
export const renameChecklistItem = (s: Scope, id: unknown, title: unknown) => updateItem(s, id, "title = $3", [cleanItemTitle(title)]);

export async function deleteChecklistItem(s: Scope, id: unknown): Promise<void> {
  if (!isUuid(id)) throw new ValidationError("Item not found.");
  const r = await s.tx.query("delete from task_checklist_items where family_id = $1 and id = $2", [s.familyId, id]);
  if (!r.rowCount) throw new ValidationError("Item not found.");
}

/** Move one item up/down within its task; renumbers sort 0..n-1. */
export async function moveChecklistItem(s: Scope, id: unknown, dir: -1 | 1): Promise<void> {
  if (!isUuid(id)) throw new ValidationError("Item not found.");
  const { rows } = await s.tx.query("select task_id from task_checklist_items where family_id = $1 and id = $2", [s.familyId, id]);
  if (!rows.length) throw new ValidationError("Item not found.");
  const order = moveItem((await getChecklist(s, rows[0].task_id)).map((i) => i.id), id, dir);
  for (const [i, itemId] of order.entries()) {
    await s.tx.query("update task_checklist_items set sort = $3 where family_id = $1 and id = $2 and sort <> $3", [s.familyId, itemId, i]);
  }
}

export async function getComments(s: Scope, taskId: unknown): Promise<Comment[]> {
  if (!isUuid(taskId)) return [];
  const { rows } = await s.tx.query(
    "select id, author_id, body, created_at from task_comments where family_id = $1 and task_id = $2 order by created_at, id limit 200",
    [s.familyId, taskId],
  );
  return rows.map((r) => ({ id: String(r.id), authorId: String(r.author_id), body: String(r.body), createdAt: r.created_at as Date }));
}

export async function addComment(s: Scope, taskId: unknown, body: unknown): Promise<string> {
  const t = await ownTask(s, taskId);
  const { rows } = await s.tx.query(
    "insert into task_comments (family_id, task_id, author_id, body) values ($1, $2, $3, $4) returning id",
    [s.familyId, t, s.userId, cleanComment(body)],
  );
  const { rows: tt } = await s.tx.query("select title from tasks where family_id = $1 and id = $2", [s.familyId, t]);
  await logEvent(s, "comment_posted", { taskId: t, taskTitle: String(tt[0].title), meta: { excerpt: excerpt(String(body)) } });
  return String(rows[0].id);
}

/** Own comments only (RLS enforces the same). Someone else's comment -> "Comment not found." */
export async function deleteComment(s: Scope, id: unknown): Promise<void> {
  if (!isUuid(id)) throw new ValidationError("Comment not found.");
  const r = await s.tx.query("delete from task_comments where family_id = $1 and id = $2 and author_id = $3", [s.familyId, id, s.userId]);
  if (!r.rowCount) throw new ValidationError("Comment not found.");
}
