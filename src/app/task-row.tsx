"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useOptimistic, useRef, useState, useTransition } from "react";
import type React from "react";
import { swipeDirection, type SwipePoint } from "@/lib/task-swipe";
import { deleteTaskAction, toggleTaskAction } from "./tasks/actions";

export type TaskRowProps = { id: string; title: string; meta: string; overdue: boolean; done: boolean; ring: string | null; important: boolean };

/** Owner accent bar: 3px left bar in the owner's color (Together = split), faded when done. */
export function rowClass(ring: string | null, done: boolean): string {
  return ["t", "own", ring ? null : "own-b", done ? "isdone" : null].filter(Boolean).join(" ");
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
    setSwipeOpen(direction === "left");
  };
  const keyDownRow = (event: React.KeyboardEvent<HTMLDivElement>) => {
    suppressClick.current = false;
    if (event.key === "ArrowLeft" && !swipeOpen) {
      event.preventDefault();
      setSwipeOpen(true);
    } else if (event.key === "Escape" && swipeOpen) {
      setSwipeOpen(false);
      if (event.target instanceof HTMLElement && event.target.classList.contains("task-delete")) event.target.blur();
    }
  };
  const remove = () => {
    setDeleteError(null);
    const form = new FormData();
    form.set("id", id);
    form.set("from", from);
    startDelete(async () => {
      const result = await deleteTaskAction({}, form);
      if (result?.error) {
        setDeleteError(result.error);
        setSwipeOpen(true);
      }
    });
  };
  return (
    <>
      <div
        className={swipeOpen ? "task-swipe is-open" : "task-swipe"}
        onTouchStart={touchStartRow}
        onTouchEnd={touchEndRow}
        onTouchCancel={() => { touchStart.current = null; }}
        onMouseDown={() => { suppressClick.current = false; }}
        onClickCapture={(event) => {
          if (!suppressClick.current) return;
          event.preventDefault();
          event.stopPropagation();
          suppressClick.current = false;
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
        <button type="button" className="task-swipe-action task-delete" aria-label={`Delete "${title}"`} disabled={deleting} onFocus={() => setSwipeOpen(true)} onClick={remove}>
          {deleting ? "Deleting…" : "Delete"}
        </button>
      </div>
      {deleteError ? <p className="task-swipe-error" role="alert">{deleteError}</p> : null}
    </>
  );
}
