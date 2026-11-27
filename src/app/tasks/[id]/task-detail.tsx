"use client";
import { CUSTOM_UNITS, REPEAT_OPTIONS } from "@/lib/recurrence";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import type React from "react";
import { COLOR_CHOICES, colorName } from "@/lib/task-color";
import { ownerVars } from "@/lib/accent";
import { initial } from "@/lib/format";
import { blankError, nearLimit } from "@/lib/form-checks";
import { reportSave } from "@/lib/save-toast";
import { decideRename } from "@/lib/rename-blur";
import { AlertPicker } from "../../alert-picker";
import { DueClearButton } from "../../due-clear";
import { completeTaskAction, deleteTaskAction, renameTaskAction, saveTaskAction, type SaveTaskState } from "../actions";

type Opt = { id: string; label: string; color?: string };
export type DetailTask = {
  id: string; title: string; notes: string; listId: string; assigneeId: string | null; color: string | null;
  important: boolean; urgent: boolean; done: boolean; dueDate: string; dueTime: string; effectiveColor: string | null;
  repeat: string; repeatEvery: number; repeatUnit: "day" | "week" | "month";
  alert: string | null; alert2: string | null;
};

/** Set named <select>s / <input>s in a form to the given values (used after React's post-action form reset). */
export function syncSelects(form: HTMLFormElement | null, values: Record<string, string>) {
  if (!form) return;
  for (const [name, v] of Object.entries(values)) {
    const el = form.elements.namedItem(name);
    if ((el instanceof HTMLSelectElement || el instanceof HTMLInputElement) && el.value !== v) el.value = v;
  }
}

const swatch = (c: string | null) => (c ? { background: c } : undefined);

export function TaskDetail({ task, lists, members, from, back }: { task: DetailTask; lists: Opt[]; members: Opt[]; from: string; back: React.ReactNode }) {
  const [save, saveAction, saving] = useActionState<SaveTaskState, FormData>(saveTaskAction, {});
  const [done, doneAction, toggling] = useActionState<SaveTaskState, FormData>(completeTaskAction, {});
  const [renamed, renameAction] = useActionState<SaveTaskState, FormData>(renameTaskAction, {});
  const [, startRename] = useTransition();
  const titleSent = useRef<string | null>(null);
  // Title saves on its own on blur/Enter (title-only action), like the checklist rename.
  const commitTitle = (el: HTMLTextAreaElement) => {
    const d = decideRename(el.value, task.title, titleSent.current);
    if (d === "revert") { el.value = task.title; setLen(task.title.length); setBlank(null); return; }
    if (d === "none") return;
    const title = el.value.trim();
    titleSent.current = title;
    const fd = new FormData(); fd.set("id", task.id); fd.set("title", title);
    startRename(() => renameAction(fd));
  };
  useEffect(() => { reportSave(renamed); if (renamed.error) titleSent.current = null; }, [renamed]);
  const [del, delAction, deleting] = useActionState<SaveTaskState, FormData>(deleteTaskAction, {});
  const [assignee, setAssignee] = useState(task.assigneeId ?? "together");
  const [override, setOverride] = useState(task.color ?? "");
  const [repeat, setRepeat] = useState(task.repeat);
  const [dueDate, setDueDate] = useState(task.dueDate);
  const [dueTime, setDueTime] = useState(task.dueTime);
  const hasDate = Boolean(dueDate);
  const hasTime = Boolean(dueTime);
  // Clearing the date also clears time and resets Repeat to Never (cleaner than blocking).
  // AlertPicker unmounts when !hasDate, so alert/alert2 are not submitted; cleanAlerts also nulls them.
  const clearDueDate = () => { setDueDate(""); setDueTime(""); setRepeat("none"); };

  const [blank, setBlank] = useState<string | null>(null);
  const [len, setLen] = useState(task.title.length);
  const formRef = useRef<HTMLFormElement>(null);
  // After a successful action React 19 auto-resets the <form>; reset puts each controlled <select>
  // back on its first <option> ("Never", first member, default color) while our state is unchanged,
  // so the DOM showed "Never" until reload. Re-sync state from the persisted props and push the
  // controlled values back into the DOM after every save.
  const [synced, setSynced] = useState(save.ok);
  if (save.ok !== synced) { // adjust state during render (no effect cascade)
    setSynced(save.ok); setRepeat(task.repeat); setAssignee(task.assigneeId ?? "together"); setOverride(task.color ?? ""); setDueDate(task.dueDate); setDueTime(task.dueTime);
  }
  useEffect(() => {
    if (!save.ok) return;
    syncSelects(formRef.current, { repeat, assignee, color: override, dueDate, dueTime });
  }, [save.ok, repeat, assignee, override, dueDate, dueTime]);
  // Save toast: each saveTaskAction result is a fresh object; report successes and validation errors.
  useEffect(() => { reportSave(save); }, [save]);
  const memberColor = members.find((m) => m.id === assignee)?.color ?? null;
  const shown = override || memberColor; // null = Together split
  const busy = saving || toggling || deleting;
  const error = blank ?? save.error ?? renamed.error ?? done.error ?? del.error;
  return (
    <>
      {/* Sheet-style header, like the add sheet: back on the left, Save on the right. Sticky, and padded by the
          top safe-area inset itself, so nothing slides under the iPhone clock and battery. */}
      <header className="task-hd">
        {back}
        <b className="task-hd-t">Edit task</b>
        <span className="task-hd-act">
          <button type="submit" form="task-form" className="add-pill" disabled={busy}>{saving ? "Saving…" : "Save"}</button>
        </span>
      </header>
      <form id="task-form" ref={formRef} action={saveAction} className={shown ? "detail own" : "detail own own-b"} style={ownerVars(shown) as React.CSSProperties | undefined} noValidate
        onSubmit={(e) => { const t = e.currentTarget.elements.namedItem("title") as HTMLTextAreaElement; const m = blankError(t.value, "Title"); setBlank(m); if (m) { e.preventDefault(); t.focus(); } }}>
        <input type="hidden" name="id" value={task.id} />
        <input type="hidden" name="from" value={from} />
        <div className="detail-title">
          <span className={task.done ? "ck done" : shown ? "ck" : "ck both"} style={!task.done && shown ? { borderColor: shown } : undefined} aria-hidden />
          <textarea name="title" defaultValue={task.title} aria-label="Title" required maxLength={200} rows={2} className={task.done ? "title-field strike" : "title-field"} autoComplete="off"
            aria-invalid={!!blank} onInput={(e) => { setLen(e.currentTarget.value.length); setBlank(null); }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); commitTitle(e.currentTarget); }
              else if (e.key === "Escape") { e.preventDefault(); e.currentTarget.value = task.title; setLen(task.title.length); setBlank(null); e.currentTarget.blur(); }
            }}
            onBlur={(e) => commitTitle(e.currentTarget)} />
        </div>
        {nearLimit(len, 200) ? <p className="count detail-count" aria-live="polite">{nearLimit(len, 200)}</p> : null}
        <section className="card">
          <label className="row">
            <span className="k">Assignee</span>
            <span className="v">
              <span className={memberColor ? "av sm" : "av sm both"} style={swatch(memberColor)} aria-hidden>{memberColor ? initial(members.find((m) => m.id === assignee)!.label) : ""}</span>
              <select name="assignee" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
                {members.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                <option value="together">Together</option>
              </select>
            </span>
          </label>
          <label className="row">
            <span className="k">Color</span>
            <span className="v">
              <span className={shown ? "dot" : "dot both"} style={swatch(shown)} aria-hidden />
              <select name="color" value={override} onChange={(e) => setOverride(e.target.value)} aria-label="Color">
                <option value="">{memberColor ? `${colorName(memberColor)} (default)` : "Together (default)"}</option>
                {COLOR_CHOICES.map((c) => <option key={c} value={c}>{colorName(c)}</option>)}
              </select>
            </span>
          </label>
          <label className="row">
            <span className="k">List</span>
            <span className="v">
              <select name="listId" defaultValue={task.listId}>
                {lists.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
              </select>
            </span>
          </label>
          <div className="row">
            <span className="k">Due</span>
            <span className="v due-in">
              <span className="due-field">
                <input type="date" name="dueDate" value={dueDate} aria-label="Due date"
                  onChange={(e) => { const v = e.target.value; if (!v) clearDueDate(); else setDueDate(v); }} />
                {hasDate ? <DueClearButton label="Clear due date" onClick={clearDueDate} /> : null}
              </span>
              <span className="due-field">
                <input type="time" name="dueTime" value={dueTime} aria-label="Due time" onChange={(e) => setDueTime(e.target.value)} />
                {hasTime ? <DueClearButton label="Clear due time" onClick={() => setDueTime("")} /> : null}
              </span>
            </span>
          </div>
          <AlertPicker key={`alert-${save.ok ?? 0}`} hasDate={hasDate} hasTime={hasTime} alert={task.alert} alert2={task.alert2} layout="row" />
          <label className="row">
            <span className="k">Repeat</span>
            <span className="v">
              <select name="repeat" value={repeat} onChange={(e) => setRepeat(e.target.value)}>
                {REPEAT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </span>
          </label>
          {repeat === "custom" && (
            <div className="row">
              <span className="k">Every</span>
              <span className="v due-in">
                <input type="number" name="repeatEvery" min={1} max={99} defaultValue={task.repeatEvery} aria-label="Repeat every" className="num" />
                <select name="repeatUnit" defaultValue={task.repeatUnit} aria-label="Repeat unit">
                  {CUSTOM_UNITS.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
                </select>
              </span>
            </div>
          )}
          <label className="row">
            <span className="k">Important</span>
            <span className="v"><input type="checkbox" name="important" defaultChecked={task.important} className="switch" role="switch" /></span>
          </label>
          <label className="row">
            <span className="k">Urgent</span>
            <span className="v"><input type="checkbox" name="urgent" defaultChecked={task.urgent} className="switch" role="switch" /></span>
          </label>
        </section>
        <p className="sec">Notes</p>
        <section className="card">
          <textarea name="notes" defaultValue={task.notes} aria-label="Notes" placeholder="Add notes" maxLength={2000} rows={3} className="notes" />
        </section>
        {/* Save lives in the header now; this keeps the polite "Saved" status next to the fields. */}
        <div className="detail-status">{save.ok && !saving ? <span className="ok" role="status">Saved</span> : null}</div>
      </form>
      {error ? <p className="err detail-err" role="alert">{error}</p> : null}
      <form action={doneAction} className="detail-actions">
        <input type="hidden" name="id" value={task.id} />
        <input type="hidden" name="from" value={from} />
        <input type="hidden" name="done" value={task.done ? "false" : "true"} />
        <button className={task.done ? "btn big undo" : "btn big complete"} disabled={busy}>
          {task.done ? "Mark not done" : "✓ Mark complete"}
        </button>
      </form>
      <form action={delAction} className="detail-actions" onSubmit={(e) => { if (!confirm(`Delete "${task.title}"?`)) e.preventDefault(); }}>
        <input type="hidden" name="id" value={task.id} />
        <input type="hidden" name="from" value={from} />
        <button className="btn danger-link" disabled={busy}>Delete task</button>
      </form>
    </>
  );
}
