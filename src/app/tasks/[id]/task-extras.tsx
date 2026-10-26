"use client";
import { useActionState } from "react";
import { extrasAction, type ExtrasState } from "../extras-actions";

export type ExtrasItem = { id: string; title: string; done: boolean };
export type ExtrasComment = { id: string; author: string; authorColor: string | null; initial: string; body: string; when: string; mine: boolean };

export function TaskExtras({ taskId, items, comments }: { taskId: string; items: ExtrasItem[]; comments: ExtrasComment[] }) {
  const [state, action, pending] = useActionState<ExtrasState, FormData>(extrasAction, {});
  const done = items.filter((i) => i.done).length;
  return (
    <>
      <p className="sec">Checklist{items.length ? ` · ${done} of ${items.length}` : ""}</p>
      <section className="card checklist">
        {items.map((it, i) => (
          // key includes title so the input resets after a rename round-trip.
          <form key={it.id + it.title} action={action} className="ci">
            <input type="hidden" name="id" value={it.id} />
            <input type="hidden" name="done" value={it.done ? "false" : "true"} />
            {/* First submit button = what Enter in the title field triggers. */}
            <button name="op" value="rename-item" hidden tabIndex={-1} aria-hidden />
            <button name="op" value="check-item" className={it.done ? "ck sm done" : "ck sm"} aria-label={it.done ? `Uncheck ${it.title}` : `Check ${it.title}`} disabled={pending} />
            <input name="title" defaultValue={it.title} maxLength={200} aria-label="Checklist item" className={it.done ? "strike" : undefined}
              onBlur={(e) => { if (e.target.value.trim() !== it.title) e.target.form?.requestSubmit(); }} />
            <button name="op" value="up-item" className="icon" aria-label="Move up" disabled={pending || i === 0}>↑</button>
            <button name="op" value="down-item" className="icon" aria-label="Move down" disabled={pending || i === items.length - 1}>↓</button>
            <button name="op" value="delete-item" className="icon" aria-label={`Delete ${it.title}`} disabled={pending}>✕</button>
          </form>
        ))}
        <form key={`add-${state.ok ?? 0}`} action={action} className="ci add">
          <input type="hidden" name="op" value="add-item" />
          <input type="hidden" name="taskId" value={taskId} />
          <span className="plus" aria-hidden>＋</span>
          <input name="title" placeholder="Add item" maxLength={200} aria-label="New checklist item" required />
        </form>
      </section>

      <p className="sec">Comments</p>
      <section className="card comments">
        {comments.length === 0 ? <p className="empty">No comments yet.</p> : null}
        {comments.map((c) => (
          <div key={c.id} className="cm">
            <span className="av sm" style={c.authorColor ? { background: c.authorColor } : undefined} aria-hidden>{c.initial}</span>
            <div className="cm-body">
              <div className="cm-head"><b>{c.author}</b> <span className="muted">{c.when}</span></div>
              <p>{c.body}</p>
            </div>
            {c.mine ? (
              <form action={action} onSubmit={(e) => { if (!confirm("Delete your comment?")) e.preventDefault(); }}>
                <input type="hidden" name="op" value="delete-comment" />
                <input type="hidden" name="id" value={c.id} />
                <button className="icon" aria-label="Delete comment" disabled={pending}>✕</button>
              </form>
            ) : null}
          </div>
        ))}
        <form key={`c-${state.ok ?? 0}`} action={action} className="cm-add">
          <input type="hidden" name="op" value="add-comment" />
          <input type="hidden" name="taskId" value={taskId} />
          <textarea name="body" placeholder="Add a comment" maxLength={500} rows={2} required aria-label="New comment" />
          <button className="btn primary sm" disabled={pending}>Post</button>
        </form>
      </section>
      {state.error ? <p className="err detail-err" role="alert">{state.error}</p> : null}
    </>
  );
}
