"use client";
import { useActionState, useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { useFormStatus } from "react-dom";
import { canAddItem } from "@/lib/form-checks";
import { reportSave } from "@/lib/save-toast";
import { decideRename } from "@/lib/rename-blur";
import { extrasAction, type ExtrasState } from "../extras-actions";

export type ExtrasItem = { id: string; title: string; done: boolean };
export type ExtrasComment = { id: string; author: string; authorColor: string | null; initial: string; body: string; when: string; mine: boolean };

export function TaskExtras({ taskId, items, comments }: { taskId: string; items: ExtrasItem[]; comments: ExtrasComment[] }) {
  const [state, action, pending] = useActionState<ExtrasState, FormData>(extrasAction, {});
  // Save toast for checklist toggle/rename/move/delete and comments (each result is a fresh object).
  useEffect(() => { reportSave(state); }, [state]);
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
            <ChecklistTitle title={it.title} done={it.done} />
            <button name="op" value="up-item" className="icon" aria-label="Move up" disabled={pending || i === 0}>↑</button>
            <button name="op" value="down-item" className="icon" aria-label="Move down" disabled={pending || i === items.length - 1}>↓</button>
            <button name="op" value="delete-item" className="icon" aria-label={`Delete ${it.title}`} disabled={pending}>✕</button>
          </form>
        ))}
        <AddItemForm taskId={taskId} />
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
          <textarea name="body" placeholder="Add a comment" maxLength={500} rows={2} required aria-label="New comment"
            onKeyDown={(e) => {
              // Cmd/Ctrl+Enter posts (plain Enter stays a new line).
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); }
            }} />
          <PostButton disabled={pending} />
        </form>
      </section>
      {state.error ? <p className="err detail-err" role="alert">{state.error}</p> : null}
    </>
  );
}

/** Comment Post button: shows "Posting…" only while this form's own submit is pending. */
function PostButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return <button type="submit" className="btn primary sm" disabled={disabled || pending}>{pending ? "Posting…" : "Post"}</button>;
}

type Pending = { key: number; title: string };

/**
 * Add-item row. A real <form> with a visible Add button so Enter / the iOS Go key submit it.
 * Adds are queued and saved one at a time, in order, so rapid Enter never drops an item typed while the
 * previous one is still saving. The field clears and keeps focus immediately; queued items show as "Saving…"
 * rows. If a save fails, its text is put back in the field (unless something new was typed) with the error.
 */
function AddItemForm({ taskId }: { taskId: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const seq = useRef(0);
  const [text, setText] = useState("");
  const [queue, setQueue] = useState<Pending[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const save = (item: Pending) => new Promise<void>((done) => {
    startTransition(async () => {
      let msg: string | null = null;
      try {
        const fd = new FormData();
        fd.set("op", "add-item"); fd.set("taskId", taskId); fd.set("title", item.title);
        const res = await extrasAction({}, fd);
        msg = res.error ?? null;
        reportSave(res);
      } catch {
        msg = "Couldn't save. Check your connection and try again.";
        reportSave({ error: msg });
      }
      if (msg) {
        setError(`"${item.title}" wasn't added: ${msg}`);
        setText((cur) => (cur.trim() ? cur : item.title));
      }
      setQueue((q) => q.filter((x) => x.key !== item.key));
      done();
    });
  });

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    ref.current?.focus();
    if (!canAddItem(text)) return;
    const item = { key: ++seq.current, title: text.trim() };
    setText("");
    setError(null);
    setQueue((q) => [...q, item]);
    chain.current = chain.current.then(() => save(item));
  };

  return (
    <>
      {queue.map((q) => (
        <div key={q.key} className="ci pending" aria-live="polite">
          <span className="ck sm" aria-hidden />
          <span className="t-pending">{q.title}</span>
          <span className="muted">Saving…</span>
        </div>
      ))}
      <form onSubmit={onSubmit} className="ci add">
        <span className="plus" aria-hidden>＋</span>
        <input ref={ref} name="title" placeholder="Add item" maxLength={200} aria-label="New checklist item" className="title-in ci-add-in"
          enterKeyHint="done" autoComplete="off" value={text} onChange={(e) => setText(e.target.value)}
          aria-invalid={!!error} />
        <button type="submit" className="btn outline sm">Add</button>
      </form>
      {error ? <p className="err" role="alert">{error}</p> : null}
    </>
  );
}

/**
 * Checklist item title: Enter or blur commits through the form's rename-item submitter (so the action
 * gets op=rename-item and the save toast fires). Empty reverts, unchanged does nothing, Escape cancels.
 * lastSent guards the Enter-then-blur double save.
 */
function ChecklistTitle({ title, done }: { title: string; done: boolean }) {
  const lastSent = useRef<string | null>(null);
  // Set by Escape so the blur it triggers is a no-op; cleared on the next focus.
  const cancelled = useRef(false);
  const commit = (el: HTMLInputElement) => {
    if (cancelled.current) return;
    const d = decideRename(el.value, title, lastSent.current);
    if (d === "revert") { el.value = title; return; }
    if (d === "none") return;
    lastSent.current = el.value.trim();
    const btn = el.form?.querySelector<HTMLButtonElement>('button[value="rename-item"]');
    el.form?.requestSubmit(btn ?? undefined);
  };
  return (
    <input name="title" defaultValue={title} maxLength={200} aria-label="Checklist item" className={done ? "strike" : undefined}
      onFocus={() => { cancelled.current = false; }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); commit(e.currentTarget); }
        else if (e.key === "Escape") {
          // Revert synchronously and mark cancelled BEFORE blur(): blur() dispatches onBlur immediately.
          e.preventDefault(); e.stopPropagation();
          const el = e.currentTarget;
          el.value = title;
          cancelled.current = true;
          el.blur();
        }
      }}
      onBlur={(e) => commit(e.currentTarget)} />
  );
}
