"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import type React from "react";
import { toggleTaskAction } from "./tasks/actions";

export type TaskRowProps = { id: string; title: string; meta: string; overdue: boolean; done: boolean; ring: string | null; important: boolean };

/** Owner accent bar: 3px left bar in the owner's color (Together = split), faded when done. */
export function rowClass(ring: string | null, done: boolean): string {
  return ["t", "own", ring ? null : "own-b", done ? "isdone" : null].filter(Boolean).join(" ");
}

export function TaskRow({ id, title, meta, overdue, done, ring, important }: TaskRowProps) {
  const [optimisticDone, setDone] = useOptimistic(done);
  const path = usePathname();
  const qs = useSearchParams().toString();
  const from = qs ? `${path}?${qs}` : path;
  const [, start] = useTransition();
  const toggle = () =>
    start(async () => {
      setDone(!optimisticDone);
      await toggleTaskAction(id, !optimisticDone);
    });
  return (
    <div className={rowClass(ring, optimisticDone)} style={ring ? ({ "--c": ring } as React.CSSProperties) : undefined}>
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
      {important && !optimisticDone ? <span className="r imp" role="img" aria-label="Important">⭐</span> : null}
    </div>
  );
}
