/**
 * Undo for row deletes, without a schema change.
 *
 * A row delete does not delete right away. The row is hidden and a "Task deleted · Undo" toast shows for
 * UNDO_WINDOW_MS. The real delete (the existing deleteTaskAction, same household and RLS scoping) runs when the
 * window ends, when another row is deleted, or when the page is hidden or left. Undo simply cancels it, so the
 * task, its id, every column and every related row (checklist items, comments, activity links, recurrence links)
 * are exactly as they were.
 */
export const UNDO_WINDOW_MS = 6000;
export const PENDING_DELETE_KEY = "family-todo:pending-delete";
export const UNDO_TOAST_TEXT = "Task deleted · ";

export type PendingDelete = {
  id: string;
  /** Page to return to if the delete has to be committed by the existing redirecting action. */
  from: string;
  /** Epoch ms when the undo window ends. */
  deadline: number;
  /** Focus target chosen when the row was deleted, used again if the delete is committed after a reload. */
  focus: unknown;
};

export function newPendingDelete(id: string, from: string, focus: unknown, now = Date.now()): PendingDelete {
  return { id, from, deadline: now + UNDO_WINDOW_MS, focus };
}

export function remainingMs(p: PendingDelete, now = Date.now()): number {
  return Math.max(0, p.deadline - now);
}

export function parsePendingDelete(raw: string | null): PendingDelete | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<PendingDelete>;
    if (typeof v.id !== "string" || typeof v.from !== "string" || typeof v.deadline !== "number") return null;
    return { id: v.id, from: v.from, deadline: v.deadline, focus: v.focus ?? null };
  } catch {
    return null;
  }
}

/**
 * Starting a new pending delete while one is open: the earlier one is committed now (only the most recent
 * delete can be undone). Returns the earlier pending delete to commit, if any.
 */
export function supersededPending(current: PendingDelete | null, nextId: string): PendingDelete | null {
  return current && current.id !== nextId ? current : null;
}
