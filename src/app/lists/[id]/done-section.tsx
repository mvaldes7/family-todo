"use client";
import { useState, useTransition } from "react";
import { TaskRow, type TaskRowProps } from "../../task-row";
import { loadListDoneAction } from "../actions";

export type ListDoneSectionProps = {
  listId: string;
  total: number;
  initial: TaskRowProps[];
  next: string | null;
};

/** Collapsed-by-default Done history on a list page. "Show more" appends the next cursor page. */
export function ListDoneSection({ listId, total, initial, next }: ListDoneSectionProps) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState(initial);
  const [cursor, setCursor] = useState(next);
  const [pending, start] = useTransition();
  if (total <= 0) return null;
  return (
    <section className="list-done">
      <button
        type="button"
        className="list-done-toggle"
        aria-expanded={open}
        aria-controls="list-done-panel"
        onClick={() => setOpen((v) => !v)}
      >
        <span>Done · {total}</span>
      </button>
      {open ? (
        <div id="list-done-panel">
          <section className="grp">
            {rows.length === 0 ? <p className="empty">Nothing done yet.</p> : rows.map((t) => <TaskRow key={t.id} {...t} />)}
          </section>
          {cursor ? (
            <button
              type="button"
              className="btn sm secondary list-done-more"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const page = await loadListDoneAction(listId, cursor);
                  setRows((prev) => [...prev, ...page.tasks]);
                  setCursor(page.next);
                })
              }
            >
              Show more
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
