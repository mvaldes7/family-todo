"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import type React from "react";
import { CUSTOM_UNITS, REPEAT_OPTIONS } from "@/lib/recurrence";
import { blankError, canAddItem, nearLimit } from "@/lib/form-checks";
import { addTaskAction, type AddTaskState } from "./tasks/actions";
import { AlertPicker } from "./alert-picker";
import { DueClearButton } from "./due-clear";
import { ownerVars } from "@/lib/accent";
import { keyboardLift } from "@/lib/save-toast";

type Opt = { id: string; label: string; color?: string };

export function AddTask({ lists, members, me, defaultListId }: { lists: Opt[]; members: Opt[]; me: string; defaultListId?: string }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState<AddTaskState, FormData>(addTaskAction, {});
  const [repeat, setRepeat] = useState("none");
  const [dueDate, setDueDate] = useState("");
  const [dueTime, setDueTime] = useState("");
  const hasDate = Boolean(dueDate);
  const hasTime = Boolean(dueTime);
  // Same as task detail: clearing the date empties time and resets Repeat to Never.
  const clearDueDate = () => { setDueDate(""); setDueTime(""); setRepeat("none"); };
  const [blank, setBlank] = useState<string | null>(null);
  const [len, setLen] = useState(0);
  const [hasText, setHasText] = useState(false); // header Add is dimmed until the trimmed title is non-empty
  const [who, setWho] = useState(me);
  const [items, setItems] = useState<{ key: number; title: string }[]>([]);
  const [item, setItem] = useState("");
  const seq = useRef(0);
  const itemRef = useRef<HTMLInputElement>(null);
  // Can't nest a form inside the sheet's form, so Enter is handled here (and never submits the task).
  // On-screen keyboard: once the viewport has resized, keep the focused field visible inside the scrolling body.
  const keepInView = (e: React.FocusEvent<HTMLDivElement>) => { const el = e.target; setTimeout(() => el.scrollIntoView({ block: "nearest" }), 250); };
  const addItem = () => {
    itemRef.current?.focus();
    if (!canAddItem(item) || items.length >= 50) return;
    setItems((xs) => [...xs, { key: ++seq.current, title: item.trim() }]);
    setItem("");
    requestAnimationFrame(() => itemRef.current?.scrollIntoView({ block: "nearest" }));
  };
  // M2: iOS Safari doesn't resize the layout viewport (or dvh) for the keyboard. While the sheet is open, publish the
  // keyboard height as --kb so the sheet shrinks above it and focused fields scroll clear of it.
  useEffect(() => {
    const vv = window.visualViewport;
    const d = dlg.current;
    if (!vv || !d) return;
    const sync = () => { d.style.setProperty("--kb", `${d.open ? keyboardLift(window.innerHeight, vv.height, vv.offsetTop) : 0}px`); };
    vv.addEventListener("resize", sync); vv.addEventListener("scroll", sync); d.addEventListener("close", sync);
    return () => { vv.removeEventListener("resize", sync); vv.removeEventListener("scroll", sync); d.removeEventListener("close", sync); };
  }, []);
  const whoColor = members.find((m) => m.id === who)?.color ?? null; // null = Together split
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
        <form ref={formRef} action={action} className={whoColor ? "stack own" : "stack own own-b"} style={ownerVars(whoColor) as React.CSSProperties | undefined} noValidate onReset={() => { setRepeat("none"); setDueDate(""); setDueTime(""); setWho(me); setItems([]); setItem(""); setBlank(null); setLen(0); setHasText(false); }}
          onSubmit={(e) => { const t = e.currentTarget.elements.namedItem("title") as HTMLInputElement; const m = blankError(t.value, "Title"); setBlank(m); if (m) { e.preventDefault(); t.focus(); } }}>
          <div className="sheet-hd">
            <button type="button" className="link" onClick={() => dlg.current?.close()}>Cancel</button>
            <b>New task</b>
            {/* Stays focusable while empty (aria-disabled), so a tap shows the inline "Title" message instead of doing nothing. */}
            <button type="submit" className="add-pill" disabled={pending} aria-disabled={!hasText || undefined}>{pending ? "Adding…" : "Add"}</button>
          </div>
          <div className="sheet-body" onFocus={keepInView}>
          <input name="title" placeholder="What needs doing?" aria-label="Title" required maxLength={200} autoComplete="off" className="title-field"
            aria-invalid={!!blank} onInput={(e) => { setLen(e.currentTarget.value.length); setHasText(e.currentTarget.value.trim() !== ""); setBlank(null); }} />
          {nearLimit(len, 200) ? <p className="count" aria-live="polite">{nearLimit(len, 200)}</p> : null}
          {blank ? <p className="err" role="alert">{blank}</p> : null}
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
                  <input type="radio" name="assignee" value={m.id} defaultChecked={m.id === me} onChange={() => setWho(m.id)} />
                  <span>{m.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="row2">
            <label>Due date
              <span className="due-field">
                <input type="date" name="dueDate" value={dueDate}
                  onChange={(e) => { const v = e.target.value; if (!v) clearDueDate(); else setDueDate(v); }} />
                {hasDate ? <DueClearButton label="Clear due date" onClick={clearDueDate} /> : null}
              </span>
            </label>
            <label>Time
              <span className="due-field">
                <input type="time" name="dueTime" value={dueTime} onChange={(e) => setDueTime(e.target.value)} />
                {hasTime ? <DueClearButton label="Clear due time" onClick={() => setDueTime("")} /> : null}
              </span>
            </label>
          </div>
          <AlertPicker key={`alert-${state.ok ?? 0}`} hasDate={hasDate} hasTime={hasTime} alert={null} alert2={null} layout="label" />
          <label>
            Repeat
            <select name="repeat" value={repeat} onChange={(e) => setRepeat(e.target.value)}>
              {REPEAT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
          {repeat === "custom" && (
            <div className="row2">
              <label>Every<input type="number" name="repeatEvery" min={1} max={99} defaultValue={1} inputMode="numeric" /></label>
              <label>Unit
                <select name="repeatUnit" defaultValue="week">
                  {CUSTOM_UNITS.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
                </select>
              </label>
            </div>
          )}
          <label className="toggle">
            <input type="checkbox" name="important" /> <span>Important</span>
          </label>
          <label className="toggle">
            <input type="checkbox" name="urgent" /> <span>Urgent</span>
          </label>
          <label>
            Notes
            <textarea name="notes" placeholder="Add notes" maxLength={2000} rows={3} className="fld-notes" />
          </label>
          <fieldset className="new-checklist">
            <legend>Checklist</legend>
            {items.map((x) => (
              <div key={x.key} className="ci">
                <input type="hidden" name="checklist" value={x.title} />
                <span className="ck sm" aria-hidden />
                <span className="t-pending">{x.title}</span>
                <button type="button" className="icon" aria-label={`Remove "${x.title}"`} onClick={() => setItems((xs) => xs.filter((y) => y.key !== x.key))}>✕</button>
              </div>
            ))}
            <div className="ci add">
              <span className="plus" aria-hidden>＋</span>
              <input ref={itemRef} placeholder="Add item" maxLength={200} aria-label="New checklist item" className="ci-add-in" enterKeyHint="done" autoComplete="off"
                value={item} onChange={(e) => setItem(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); addItem(); } }} />
              <button type="button" className="btn outline sm" onClick={addItem}>Add</button>
            </div>
          </fieldset>
          {state.error ? <p className="err" role="alert">{state.error}</p> : null}
          </div>
        </form>
      </dialog>
    </>
  );
}
