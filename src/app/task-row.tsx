"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import type React from "react";
import { DELETE_FOCUS_KEY, SWIPE_OPEN_EVENT, focusAfterDelete, swipeDirection, type SwipePoint } from "@/lib/task-swipe";
import { DELETE_REQUESTED_EVENT } from "./delete-focus";
import { deleteTaskAction, toggleTaskAction } from "./tasks/actions";

export type TaskRowProps = { id: string; title: string; meta: string; overdue: boolean; done: boolean; ring: string | null; important: boolean };

/** Owner accent bar: 3px left bar in the owner's color (Together = split), faded when done. */
export function rowClass(ring: string | null, done: boolean): string {
  return ["t", "own", ring ? null : "own-b", done ? "isdone" : null].filter(Boolean).join(" ");
}

/** Remember which row (or "Add task") should get focus once the delete redirect lands. */
function rememberFocusAfterDelete(wrapper: HTMLElement | null) {
  if (!wrapper) return;
  const rows = Array.from(document.querySelectorAll<HTMLElement>(".task-swipe"));
  const target = focusAfterDelete(rows.map((r) => r.dataset.taskId ?? ""), rows.indexOf(wrapper));
  if (!target) return;
  try {
    sessionStorage.setItem(DELETE_FOCUS_KEY, JSON.stringify(target));
  } catch {
    // Storage can be unavailable (private mode); the delete still works, focus just isn't restored.
  }
}

export function TaskRow({ id, title, meta, overdue, done, ring, important }: TaskRowProps) {
  const [optimisticDone, setDone] = useOptimistic(done);
  const [swipeOpen, setSwipeOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const path = usePathname();
  const qs = useSearchParams().toString();
  const from = qs ? `${path}?${qs}` : path;
  const [, start] = useTransition();
  const [deleting, startDelete] = useTransition();
  const touchStart = useRef<SwipePoint | null>(null);
  const suppressClick = useRef(false);
  const openRow = () => {
    setSwipeOpen(true);
    window.dispatchEvent(new CustomEvent(SWIPE_OPEN_EVENT, { detail: id }));
  };
  useEffect(() => {
    const onOtherOpen = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== id) setSwipeOpen(false);
    };
    window.addEventListener(SWIPE_OPEN_EVENT, onOtherOpen);
    return () => window.removeEventListener(SWIPE_OPEN_EVENT, onOtherOpen);
  }, [id]);
  const toggle = () =>
    start(async () => {
      setDone(!optimisticDone);
      await toggleTaskAction(id, !optimisticDone);
    });
  const touchStartRow = (event: React.TouchEvent<HTMLDivElement>) => {
    suppressClick.current = false;
    const touch = event.changedTouches[0];
    touchStart.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
  };
  const touchEndRow = (event: React.TouchEvent<HTMLDivElement>) => {
    const startPoint = touchStart.current;
    const touch = event.changedTouches[0];
    touchStart.current = null;
    if (!startPoint || !touch) return;
    const direction = swipeDirection(startPoint, { x: touch.clientX, y: touch.clientY });
    if (!direction) return;
    suppressClick.current = true;
    if (direction === "right" && !swipeOpen) return;
    if (direction === "left") openRow();
    else setSwipeOpen(false);
  };
  const keyDownRow = (event: React.KeyboardEvent<HTMLDivElement>) => {
    suppressClick.current = false;
    if (event.key === "ArrowLeft" && !swipeOpen) {
      event.preventDefault();
      openRow();
    } else if (event.key === "Escape" && swipeOpen) {
      setSwipeOpen(false);
      // Return focus to the row itself (its title link) instead of dropping it to the page body.
      if (event.target instanceof HTMLElement && event.target.classList.contains("task-delete")) {
        event.currentTarget.querySelector<HTMLElement>("a.tx")?.focus();
      }
    }
  };
  const remove = (event: React.MouseEvent<HTMLButtonElement>) => {
    setDeleteError(null);
    rememberFocusAfterDelete(event.currentTarget.closest<HTMLElement>(".task-swipe"));
    const form = new FormData();
    form.set("id", id);
    form.set("from", from);
    window.dispatchEvent(new Event(DELETE_REQUESTED_EVENT));
    startDelete(async () => {
      const result = await deleteTaskAction({}, form);
      if (result?.error) {
        try { sessionStorage.removeItem(DELETE_FOCUS_KEY); } catch {}
        setDeleteError(result.error);
        openRow();
      }
    });
  };
  return (
    <>
      <div
        data-task-id={id}
        className={swipeOpen ? "task-swipe is-open" : "task-swipe"}
        onTouchStart={touchStartRow}
        onTouchEnd={touchEndRow}
        onTouchCancel={() => { touchStart.current = null; }}
        onMouseDown={() => { suppressClick.current = false; }}
        onClickCapture={(event) => {
          if (suppressClick.current) {
            event.preventDefault();
            event.stopPropagation();
            suppressClick.current = false;
            return;
          }
          // Tapping an open row closes it instead of opening its details or toggling it.
          if (swipeOpen && event.target instanceof Element && !event.target.closest(".task-swipe-action, .task-hover-delete")) {
            event.preventDefault();
            event.stopPropagation();
            setSwipeOpen(false);
          }
        }}
        onKeyDown={keyDownRow}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setSwipeOpen(false);
        }}
      >
        <div className={`${rowClass(ring, optimisticDone)} task-swipe-row`} style={ring ? ({ "--c": ring } as React.CSSProperties) : undefined}>
          <button
            type="button"
            className={optimisticDone ? "ck done" : "ck"}
            style={!optimisticDone && ring ? { borderColor: ring } : undefined}
            onClick={toggle}
            aria-pressed={optimisticDone}
            aria-label={optimisticDone ? `Mark "${title}" not done` : `Mark "${title}" done`}
          />
          <Link className="tx" href={`/tasks/${id}?from=${encodeURIComponent(from)}`}>
            <div className={optimisticDone ? "strike" : undefined}>{title}</div>
            {meta ? <div className={optimisticDone ? "meta strike" : overdue ? "meta due" : "meta"}>{meta}</div> : null}
          </Link>
          {important && !optimisticDone ? (
            <svg className="r imp" width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-label="Important" role="img">
              <path d="m12 2.25 2.91 5.89 6.5.95-4.7 4.58 1.11 6.47L12 17.08l-5.82 3.06 1.11-6.47-4.7-4.58 6.5-.95L12 2.25Z" />
            </svg>
          ) : null}
        </div>
        <button type="button" className="task-swipe-action task-delete" aria-label={`Delete "${title}"`} disabled={deleting} onFocus={openRow} onClick={remove}>
          {deleting ? "Deleting…" : "Delete"}
        </button>
        {/* Desktop pointer only (see CSS): appears on row hover or its own keyboard focus. */}
        <button type="button" className="task-hover-delete" aria-label={`Delete "${title}"`} disabled={deleting} onClick={remove}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
            <path d="M4 7h16" />
            <path d="M10 11v6" />
            <path d="M14 11v6" />
            <path d="M6 7l1 13h10l1-13" />
            <path d="M9 7V4h6v3" />
          </svg>
        </button>
      </div>
      {deleteError ? <p className="task-swipe-error" role="alert">{deleteError}</p> : null}
    </>
  );
}
