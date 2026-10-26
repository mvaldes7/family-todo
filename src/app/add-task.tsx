"use client";
import { useActionState, useEffect, useRef } from "react";
import { addTaskAction, type AddTaskState } from "./tasks/actions";

type Opt = { id: string; label: string; color?: string };

export function AddTask({ lists, members, me, defaultListId }: { lists: Opt[]; members: Opt[]; me: string; defaultListId?: string }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState<AddTaskState, FormData>(addTaskAction, {});
  useEffect(() => {
    if (state.ok) {
      formRef.current?.reset();
      dlg.current?.close();
    }
  }, [state.ok]);
  return (
    <>
      <button type="button" className="fab" aria-label="Add task" onClick={() => dlg.current?.showModal()}>+</button>
      <dialog ref={dlg} className="sheet" aria-label="New task" onClick={(e) => e.target === dlg.current && dlg.current?.close()}>
        <form ref={formRef} action={action} className="stack">
          <div className="sheet-hd">
            <button type="button" className="link" onClick={() => dlg.current?.close()}>Cancel</button>
            <b>New task</b>
            <button type="submit" className="link strong" disabled={pending}>{pending ? "Adding…" : "Add"}</button>
          </div>
          <input name="title" placeholder="What needs doing?" aria-label="Title" required maxLength={200} autoComplete="off" className="title-in" />
          <label>
            List
            <select name="listId" defaultValue={defaultListId ?? lists[0]?.id}>
              {lists.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
            </select>
          </label>
          <fieldset className="seg-in">
            <legend>Who</legend>
            <div className="seg-opts">
              {[...members, { id: "together", label: "Together" }].map((m) => (
                <label key={m.id}>
                  <input type="radio" name="assignee" value={m.id} defaultChecked={m.id === me} />
                  <span>{m.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="row2">
            <label>Due date<input type="date" name="dueDate" /></label>
            <label>Time<input type="time" name="dueTime" /></label>
          </div>
          <label className="toggle">
            <input type="checkbox" name="important" /> <span>Important</span>
          </label>
          {state.error ? <p className="err" role="alert">{state.error}</p> : null}
        </form>
      </dialog>
    </>
  );
}
