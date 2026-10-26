"use client";
import { useActionState, useEffect, useRef } from "react";
import { createListAction, updateListAction, type ListState } from "./lists/actions";

export function NewListForm() {
  const ref = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState<ListState, FormData>(createListAction, {});
  useEffect(() => { if (state.ok) ref.current?.reset(); }, [state.ok]);
  return (
    <form ref={ref} action={action} className="inline-form">
      <input name="emoji" aria-label="Emoji" placeholder="📋" className="emoji-in" maxLength={16} />
      <input name="name" aria-label="New list name" placeholder="New list" required maxLength={40} />
      <button className="btn primary sm" disabled={pending}>Add</button>
      {state.error ? <p className="err" role="alert">{state.error}</p> : null}
    </form>
  );
}

export function EditList({ id, name, emoji, canDelete }: { id: string; name: string; emoji: string; canDelete: boolean }) {
  const [state, action, pending] = useActionState<ListState, FormData>(updateListAction, {});
  return (
    <details className="edit">
      <summary aria-label={`Edit ${name}`}>Edit</summary>
      <form action={action} className="inline-form">
        <input type="hidden" name="id" value={id} />
        <input name="emoji" aria-label="Emoji" defaultValue={emoji} className="emoji-in" maxLength={16} />
        <input name="name" aria-label="List name" defaultValue={name} required maxLength={40} />
        <button className="btn primary sm" name="intent" value="save" disabled={pending}>Save</button>
        {canDelete ? (
          <button
            className="btn danger sm"
            name="intent"
            value="delete"
            disabled={pending}
            onClick={(e) => { if (!confirm(`Delete "${name}" and its tasks?`)) e.preventDefault(); }}
          >Delete</button>
        ) : null}
        {state.error ? <p className="err" role="alert">{state.error}</p> : null}
      </form>
    </details>
  );
}
