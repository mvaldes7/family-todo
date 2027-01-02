"use client";
import { useEffect, useState } from "react";
import { DELETE_FOCUS_KEY, TASK_DELETED_MESSAGE, type DeleteFocusTarget } from "@/lib/task-swipe";

/** Fired on window after a row delete has been requested, so focus can be restored once the redirect lands. */
export const DELETE_REQUESTED_EVENT = "family-todo:delete-requested";

/**
 * Mounted once in the root layout, so it survives the redirect that follows a row delete.
 * After a delete it moves focus to the next row (or the previous row, or "Add task" when none remain)
 * and announces "Task deleted" through a polite live region.
 */
export function DeleteFocus() {
  const [message, setMessage] = useState("");
  useEffect(() => {
    let timer = 0;
    let announceTimer = 0;
    const restore = () => {
      let raw: string | null = null;
      try {
        raw = sessionStorage.getItem(DELETE_FOCUS_KEY);
      } catch {
        return;
      }
      if (raw === null) return;
      let target: DeleteFocusTarget;
      try {
        target = JSON.parse(raw) as DeleteFocusTarget;
      } catch {
        try { sessionStorage.removeItem(DELETE_FOCUS_KEY); } catch {}
        return;
      }
      let tries = 0;
      const apply = () => {
        const rows = Array.from(document.querySelectorAll<HTMLElement>(".task-swipe"));
        // Wait until the refreshed list has rendered and the deleted row is gone.
        const pending = rows.some((r) => r.dataset.taskId === target.deleted);
        const el = pending ? null : target.kind === "add"
          ? document.querySelector<HTMLElement>('.fab[aria-label="Add task"]')
          : rows.find((r) => r.dataset.taskId === target.id)?.querySelector<HTMLElement>("a.tx") ?? null;
        if (!el && tries++ < 60) {
          timer = window.setTimeout(apply, 50);
          return;
        }
        try { sessionStorage.removeItem(DELETE_FOCUS_KEY); } catch {}
        el?.focus();
        // Clear first so a repeated delete is announced again.
        setMessage("");
        announceTimer = window.setTimeout(() => setMessage(TASK_DELETED_MESSAGE), 50);
      };
      window.clearTimeout(timer);
      apply();
    };
    window.addEventListener(DELETE_REQUESTED_EVENT, restore);
    restore();
    return () => {
      window.removeEventListener(DELETE_REQUESTED_EVENT, restore);
      window.clearTimeout(timer);
      window.clearTimeout(announceTimer);
    };
  }, []);
  return <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">{message}</div>;
}
