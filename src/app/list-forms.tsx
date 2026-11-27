"use client";
import Link from "next/link";
import { startTransition, useActionState, useEffect, useReducer, useRef } from "react";
import { EmojiPicker } from "./emoji-picker";
import { editReducer } from "./list-edit-state";
import { createListAction, updateListAction, type ListState } from "./lists/actions";

export function NewListForm() {
  const ref = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState<ListState, FormData>(createListAction, {});
  useEffect(() => { if (state.ok) ref.current?.reset(); }, [state.ok]);
  return (
    <form ref={ref} action={action} className="inline-form">
      <EmojiPicker />
      <input name="name" aria-label="New list name" placeholder="New list" required maxLength={40} />
      <button className="btn primary sm" disabled={pending}>{pending ? "Adding…" : "Add"}</button>
      {state.error ? <p className="err" role="alert">{state.error}</p> : null}
    </form>
  );
}

export type ListRowProps = { id: string; name: string; emoji: string; open: number; canDelete: boolean };

/** A list row that swaps in place to an edit form; closes after a successful save, stays open on error. */
export function ListRow({ id, name, emoji, open, canDelete }: ListRowProps) {
  const [state, action, pending] = useActionState<ListState, FormData>(updateListAction, {});
  const [editing, dispatch] = useReducer(editReducer, false);
  const lastOk = useRef(0);
  useEffect(() => {
    dispatch({ type: "result", state, prevOk: lastOk.current });
    lastOk.current = state.ok ?? 0;
  }, [state]);
  if (!editing) {
    return (
      <div className="t list-row">
        <Link href={`/lists/${id}`} className="list-link">
          <span className="emoji" aria-hidden>{emoji}</span>
          <span className="nm">{name}</span>
          <span className="r">{open} left</span>
        </Link>
        <button type="button" className="link edit-btn" aria-label={`Edit ${name}`} onClick={() => dispatch({ type: "open" })}>Edit</button>
      </div>
    );
  }
  return (
    <form action={action} className="t edit-form" aria-label={`Edit ${name}`}>
      <input type="hidden" name="id" value={id} />
      <EmojiPicker defaultValue={emoji} />
      <input name="name" aria-label="List name" defaultValue={name} required maxLength={40} autoFocus />
      <div className="edit-actions">
        {canDelete ? (
          // type="button": never the form's default button, so Enter in the name field can only Save (H4).
          <button
            type="button"
            className="btn danger sm"
            disabled={pending}
            onClick={(e) => {
              if (!confirm(`Delete "${name}" and its tasks?`)) return;
              const fd = new FormData(e.currentTarget.form ?? undefined);
              fd.set("intent", "delete");
              startTransition(() => action(fd));
            }}
          >Delete</button>
        ) : null}
        <span className="spacer" />
        <button type="button" className="link" onClick={() => dispatch({ type: "cancel" })} disabled={pending}>Cancel</button>
        <button type="submit" className="btn primary sm" name="intent" value="save" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
      </div>
      {state.error ? <p className="err" role="alert">{state.error}</p> : null}
    </form>
  );
}
