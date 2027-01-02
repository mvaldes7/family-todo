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

/** sessionStorage key listing task ids whose delete has been committed, so nothing can offer undo for them again. */
export const COMMITTED_DELETES_KEY = "family-todo:committed-deletes";
export const COMMIT_DELETE_URL = "/api/tasks/commit-delete";

export function parseCommitted(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(-20) : [];
  } catch {
    return [];
  }
}

export function addCommitted(list: readonly string[], id: string): string[] {
  return [...list.filter((x) => x !== id), id].slice(-20);
}

/** A stored pending delete is stale once its delete has been committed. */
export function pendingIsCommitted(p: PendingDelete | null, committed: readonly string[]): boolean {
  return Boolean(p && committed.includes(p.id));
}

type KeyLike = { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean };
type TargetLike = { tagName?: string; type?: string; isContentEditable?: boolean } | null;

/** Ctrl+Z or Cmd+Z, without Shift or Alt, and not while typing in a text field or editable element. */
export function isUndoShortcut(e: KeyLike, target: TargetLike): boolean {
  if (e.key.toLowerCase() !== "z" || e.altKey || e.shiftKey) return false;
  if (!(e.ctrlKey || e.metaKey)) return false;
  if (target) {
    const tag = (target.tagName ?? "").toLowerCase();
    if (tag === "textarea" || tag === "select" || target.isContentEditable) return false;
    if (tag === "input") {
      const type = (target.type ?? "text").toLowerCase();
      if (!["button", "checkbox", "radio", "submit", "reset"].includes(type)) return false;
    }
  }
  return true;
}

export function isMacPlatform(platform: string): boolean {
  return /mac|iphone|ipad|ipod/i.test(platform);
}

export function undoAnnouncement(mac: boolean): string {
  return "Task deleted. Press " + (mac ? "Command" : "Control") + "+Z to undo.";
}
