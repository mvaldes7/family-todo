"use client";
import { useOptimistic, useTransition } from "react";
import { toggleTaskAction } from "./tasks/actions";

export type TaskRowProps = { id: string; title: string; meta: string; overdue: boolean; done: boolean; ring: string | null; important: boolean };

export function TaskRow({ id, title, meta, overdue, done, ring, important }: TaskRowProps) {
  const [optimisticDone, setDone] = useOptimistic(done);
  const [, start] = useTransition();
  const toggle = () =>
    start(async () => {
      setDone(!optimisticDone);
      await toggleTaskAction(id, !optimisticDone);
    });
  return (
    <div className="t">
      <button
        type="button"
        className={optimisticDone ? "ck done" : "ck"}
        style={!optimisticDone && ring ? { borderColor: ring } : undefined}
        onClick={toggle}
        aria-pressed={optimisticDone}
        aria-label={optimisticDone ? `Mark "${title}" not done` : `Mark "${title}" done`}
      />
      <div className="tx">
        <div className={optimisticDone ? "strike" : undefined}>{title}</div>
        {meta ? <div className={optimisticDone ? "meta strike" : overdue ? "meta due" : "meta"}>{meta}</div> : null}
      </div>
      {important && !optimisticDone ? <span className="r imp" role="img" aria-label="Important">⭐</span> : null}
    </div>
  );
}
