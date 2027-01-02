"use client";
import { useEffect, useRef, useState } from "react";
import { DELETE_FOCUS_KEY, type DeleteFocusTarget } from "@/lib/task-swipe";
import {
  PENDING_DELETE_KEY, UNDO_TOAST_TEXT, newPendingDelete, parsePendingDelete, remainingMs, supersededPending, type PendingDelete,
} from "@/lib/pending-delete";
import { commitDeleteAction } from "./tasks/actions";

/** Fired on window by a row's Delete button, with the task id and the page to return to. */
export const DELETE_REQUESTED_EVENT = "family-todo:delete-requested";
export type DeleteRequest = { id: string; from: string };

const HIDDEN_ATTR = "data-pending-delete";

function readPending(): PendingDelete | null {
  try { return parsePendingDelete(sessionStorage.getItem(PENDING_DELETE_KEY)); } catch { return null; }
}
function writePending(p: PendingDelete | null) {
  try {
    if (p) sessionStorage.setItem(PENDING_DELETE_KEY, JSON.stringify(p));
    else sessionStorage.removeItem(PENDING_DELETE_KEY);
  } catch {}
}
function rowsFor(id: string) {
  return Array.from(document.querySelectorAll<HTMLElement>(".task-swipe")).filter((r) => r.dataset.taskId === id);
}
function setHidden(id: string, hidden: boolean) {
  for (const r of rowsFor(id)) {
    if (hidden) r.setAttribute(HIDDEN_ATTR, "");
    else r.removeAttribute(HIDDEN_ATTR);
  }
}
function visibleRows() {
  return Array.from(document.querySelectorAll<HTMLElement>(".task-swipe")).filter((r) => !r.hasAttribute(HIDDEN_ATTR));
}

/**
 * Mounted once in the root layout. Handles row deletes with undo:
 * - hides the deleted row, moves focus to the next row (or the previous row, or "Add task"), and shows a
 *   "Task deleted · Undo" toast for about 6 seconds, announced through the toast's polite live region;
 * - commits the delete when the window ends, when another row is deleted, or when the page is hidden or left;
 * - Undo cancels the delete and moves focus back to the restored row.
 */
export function DeleteFocus() {
  const [toast, setToast] = useState<PendingDelete | null>(null);
  const [announce, setAnnounce] = useState("");
  const pendingRef = useRef<PendingDelete | null>(null);
  const timerRef = useRef(0);
  const committing = useRef(new Set<string>());
  const undoRef = useRef<() => void>(() => {});

  useEffect(() => {
    const say = (text: string) => {
      setAnnounce("");
      window.setTimeout(() => setAnnounce(text), 50);
    };
    const focusAfter = (focus: unknown) => {
      const target = focus as DeleteFocusTarget | null;
      const rows = visibleRows();
      const el = target && target.kind === "row"
        ? rows.find((r) => r.dataset.taskId === target.id)?.querySelector<HTMLElement>("a.tx") ?? null
        : null;
      (el ?? document.querySelector<HTMLElement>('.fab[aria-label="Add task"]'))?.focus();
    };
    const commit = async (p: PendingDelete) => {
      if (committing.current.has(p.id)) return;
      committing.current.add(p.id);
      if (pendingRef.current?.id === p.id) {
        pendingRef.current = null;
        writePending(null);
        window.clearTimeout(timerRef.current);
        setToast(null);
      }
      let failed = false;
      try {
        const result = await commitDeleteAction(p.id);
        // "Task not found" means it is already gone (for example committed by another tab).
        failed = Boolean(result?.error) && result.error !== "Task not found.";
      } catch {
        failed = true;
      }
      committing.current.delete(p.id);
      if (failed) {
        setHidden(p.id, false);
        say("Couldn't delete the task");
      }
    };
    const schedule = (p: PendingDelete) => {
      window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => { void commit(p); }, remainingMs(p));
    };
    const showPending = (p: PendingDelete) => {
      pendingRef.current = p;
      setHidden(p.id, true);
      setToast(p);
      schedule(p);
    };

    const onDelete = (event: Event) => {
      const req = (event as CustomEvent<DeleteRequest>).detail;
      if (!req?.id) return;
      const earlier = supersededPending(pendingRef.current, req.id);
      if (earlier) void commit(earlier);
      let focus: unknown = null;
      try { focus = JSON.parse(sessionStorage.getItem(DELETE_FOCUS_KEY) ?? "null"); } catch {}
      try { sessionStorage.removeItem(DELETE_FOCUS_KEY); } catch {}
      const p = newPendingDelete(req.id, req.from, focus);
      writePending(p);
      showPending(p);
      focusAfter(focus);
      say(UNDO_TOAST_TEXT + "Undo");
    };

    // Rows rendered after a client navigation (or refresh) need the hidden state re-applied.
    const observer = new MutationObserver(() => {
      const p = pendingRef.current;
      if (p) setHidden(p.id, true);
    });
    observer.observe(document.body, { childList: true, subtree: true });

    // Leaving the page within the app (client navigation) commits the pending delete right away.
    // A reload or closing the tab does not: the pending delete stays in sessionStorage, and the next page
    // load in this tab commits it if the window has ended, or resumes the undo window if it hasn't.
    // If the tab was closed, sessionStorage is gone, so the task stays (nothing is lost).
    const onNavClick = (event: MouseEvent) => {
      const p = pendingRef.current;
      if (!p || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const a = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!a || a.getAttribute("target") === "_blank") return;
      const url = new URL((a as HTMLAnchorElement).href, location.href);
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search) return;
      void commit(p);
    };
    window.addEventListener(DELETE_REQUESTED_EVENT, onDelete);
    document.addEventListener("click", onNavClick, true);

    // A reload during the undo window: resume it, or commit if the window already ended.
    const stored = readPending();
    if (stored) {
      if (remainingMs(stored) > 0) showPending(stored);
      else { writePending(null); void commit(stored); }
    }

    undoRef.current = () => {
      const p = pendingRef.current;
      if (!p) return;
      pendingRef.current = null;
      writePending(null);
      window.clearTimeout(timerRef.current);
      setToast(null);
      setHidden(p.id, false);
      rowsFor(p.id)[0]?.querySelector<HTMLElement>("a.tx")?.focus();
      say("Task restored");
    };

    return () => {
      observer.disconnect();
      window.removeEventListener(DELETE_REQUESTED_EVENT, onDelete);
      document.removeEventListener("click", onNavClick, true);
      window.clearTimeout(timerRef.current);
    };
  }, []);

  const undo = () => undoRef.current();

  return (
    <>
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">{announce}</div>
      {toast ? (
        <div className="toast-wrap undo-toast-wrap">
          <div className="toast show undo-toast">
            <span>{UNDO_TOAST_TEXT.trimEnd()}</span>
            <button type="button" className="undo-toast-btn" onClick={undo}>Undo</button>
          </div>
        </div>
      ) : null}
    </>
  );
}
