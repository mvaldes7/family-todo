export type SwipePoint = { x: number; y: number };
export type SwipeDirection = "left" | "right";

const SWIPE_THRESHOLD = 48;

export function swipeDirection(start: SwipePoint, end: SwipePoint): SwipeDirection | null {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (Math.abs(dx) < SWIPE_THRESHOLD || Math.abs(dx) <= Math.abs(dy)) return null;
  return dx < 0 ? "left" : "right";
}

/** Fired by a row when it opens, so every other open row closes (one open row at a time). */
export const SWIPE_OPEN_EVENT = "family-todo:swipe-open";

/** Where focus goes after a task row is deleted. */
export type DeleteFocusTarget = { deleted: string } & ({ kind: "row"; id: string } | { kind: "add" });

/**
 * After deleting the row at `index` from `ids` (in page order): the next row, or the previous row when it
 * was last, or "Add task" when no rows remain. Returns null when the index is out of range.
 */
export function focusAfterDelete(ids: readonly string[], index: number): DeleteFocusTarget | null {
  if (index < 0 || index >= ids.length) return null;
  const next = ids[index + 1] ?? (index > 0 ? ids[index - 1] : undefined);
  const deleted = ids[index];
  return next === undefined ? { kind: "add", deleted } : { kind: "row", id: next, deleted };
}

/** sessionStorage key carrying the post-delete focus target across the delete action's redirect. */
export const DELETE_FOCUS_KEY = "family-todo:delete-focus";
export const TASK_DELETED_MESSAGE = "Task deleted";
