"use client";
import { CUSTOM_UNITS, REPEAT_OPTIONS } from "@/lib/recurrence";
import { useActionState, useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type React from "react";
import { COLOR_CHOICES, colorName } from "@/lib/task-color";
import { ownerVars } from "@/lib/accent";
import { initial } from "@/lib/format";
import { blankError, nearLimit } from "@/lib/form-checks";
import { createAutosave, delayFor, shouldHoldLink, type AutosaveStatus } from "@/lib/autosave";
import { AlertPicker } from "../../alert-picker";
import { DueClearButton } from "../../due-clear";
import { completeTaskAction, deleteTaskAction, saveTaskAction, type SaveTaskState } from "../actions";

type Opt = { id: string; label: string; color?: string };
export type DetailTask = {
  id: string; title: string; notes: string; listId: string; assigneeId: string | null; color: string | null;
  important: boolean; urgent: boolean; done: boolean; dueDate: string; dueTime: string; effectiveColor: string | null;
  repeat: string; repeatEvery: number; repeatUnit: "day" | "week" | "month";
  alert: string | null; alert2: string | null;
};

const swatch = (c: string | null) => (c ? { background: c } : undefined);

export function TaskDetail({ task, lists, members, from, back }: { task: DetailTask; lists: Opt[]; members: Opt[]; from: string; back: React.ReactNode }) {
  const [done, doneAction, toggling] = useActionState<SaveTaskState, FormData>(completeTaskAction, {});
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
  const doneRef = useRef<HTMLFormElement>(null);
  const router = useRouter();

  // Autosave (H5): every field saves on its own; there is no Save button. The form is never submitted as a React
  // form action, so React never resets it and every control keeps exactly what is on screen.
  const savedTitle = useRef(task.title);
  const [status, setStatus] = useState<AutosaveStatus>({ kind: "idle" });
  const auto = useRef<ReturnType<typeof createAutosave> | null>(null);
  const read = useCallback((): string => {
    const form = formRef.current;
    if (!form) return "";
    const fd = new FormData(form);
    // A blank title is never sent (it shows the inline error instead); the other fields still save.
    if (!String(fd.get("title") ?? "").trim()) fd.set("title", savedTitle.current);
    return new URLSearchParams(fd as unknown as Record<string, string>).toString();
  }, []);
  useEffect(() => {
    const a = createAutosave({
      read, initial: read(), onStatus: setStatus,
      onSaved: (snap) => { savedTitle.current = new URLSearchParams(snap).get("title") ?? savedTitle.current; },
      save: (snap) => {
        const fd = new FormData();
        for (const [k, v] of new URLSearchParams(snap)) fd.append(k, v);
        return saveTaskAction({}, fd);
      },
    });
    auto.current = a;
    // Never lose edits when the page goes away: app switch / lock (visibilitychange), tab close or bfcache
    // (pagehide), reload (beforeunload asks first), and swipe-back or browser back (unmount).
    const onHide = () => { if (document.visibilityState === "hidden") void a.flush(); };
    const onPageHide = () => { void a.flush(); };
    const onBeforeUnload = (e: BeforeUnloadEvent) => { if (a.dirty()) { void a.flush(); e.preventDefault(); } };
    // In-app links (the back pill, the tab bar): hold the navigation until pending edits are saved.
    let warned = false;
    const onClick = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!el || !a.dirty()) return;
      if (!shouldHoldLink({ href: el.href, target: el.target, hasDownload: el.hasAttribute("download") }, e, location.href)) return;
      e.preventDefault(); e.stopPropagation();
      const to = new URL(el.href); const href = to.pathname + to.search + to.hash;
      if (warned && a.status.kind === "error") {
        if (confirm("Your last change didn't save. Leave without it?")) { a.stop(); router.push(href); }
        return;
      }
      void a.flush().then((ok) => { if (ok) router.push(href); else warned = true; });
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
      void a.flush();
    };
  }, [read, router]);
  const schedule = (ms: number) => auto.current?.schedule(ms);
  // State-driven fields (assignee, color, due, repeat, and the clear buttons) save once React has committed them.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    auto.current?.schedule(250);
  }, [assignee, override, repeat, dueDate, dueTime]);
  const revertTitle = (el: HTMLTextAreaElement) => { el.value = savedTitle.current; setLen(el.value.length); setBlank(null); };
  const memberColor = members.find((m) => m.id === assignee)?.color ?? null;
  const shown = override || memberColor; // null = Together split
  const busy = toggling || deleting;
  const saveError = status.kind === "error" ? status.message : null;
  const retryable = status.kind === "error" && status.retryable;
  const error = blank ?? saveError ?? done.error ?? del.error;
  const label = status.kind === "saving" ? "Saving…" : status.kind === "saved" ? "Saved" : status.kind === "error" ? "Not saved" : "";
  return (
    <>
      {/* Sheet-style header: back on the left, autosave status on the right (Saving… / Saved / Not saved + Retry).
          Sticky, and padded by the top safe-area inset itself, so nothing slides under the iPhone clock and battery. */}
      <header className="task-hd">
        {back}
        <b className="task-hd-t">Edit task</b>
        <span className="task-hd-act">
          <span className={retryable ? "as-status sr-only" : "as-status"} role="status" aria-live="polite">{label}</span>
          {retryable ? <button type="button" className="as-retry" onClick={() => void auto.current?.retry()}>Retry</button> : null}
        </span>
      </header>
      <form id="task-form" ref={formRef} className={shown ? "detail own" : "detail own own-b"} style={ownerVars(shown) as React.CSSProperties | undefined} noValidate
        onChange={(e) => schedule(delayFor(e.target as unknown as HTMLInputElement))}
        onSubmit={(e) => { e.preventDefault(); void auto.current?.flush(); }}>
        <input type="hidden" name="id" value={task.id} />
        <input type="hidden" name="from" value={from} />
        <div className="detail-title">
          <span className={task.done ? "ck done" : shown ? "ck" : "ck both"} style={!task.done && shown ? { borderColor: shown } : undefined} aria-hidden />
          <textarea name="title" defaultValue={task.title} aria-label="Title" required maxLength={200} rows={2} className={task.done ? "title-field strike" : "title-field"} autoComplete="off"
            aria-invalid={!!blank} onInput={(e) => { setLen(e.currentTarget.value.length); setBlank(blankError(e.currentTarget.value, "Title")); }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void auto.current?.flush(); }
              else if (e.key === "Escape") { e.preventDefault(); revertTitle(e.currentTarget); schedule(0); e.currentTarget.blur(); }
            }}
            onBlur={(e) => { if (!e.currentTarget.value.trim()) revertTitle(e.currentTarget); void auto.current?.flush(); }} />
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
          <AlertPicker hasDate={hasDate} hasTime={hasTime} alert={task.alert} alert2={task.alert2} layout="row" />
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
          <textarea name="notes" defaultValue={task.notes} aria-label="Notes" placeholder="Add notes" maxLength={2000} rows={3} className="notes"
            onBlur={() => void auto.current?.flush()} />
        </section>
        <p className="detail-hint">Changes save automatically.</p>
      </form>
      <div className="detail-msg" aria-live="polite">{error ? <p className="err detail-err">{error}</p> : null}</div>
      {/* Complete saves pending edits first, so a repeating task's next occurrence copies the latest fields. */}
      <form ref={doneRef} action={doneAction} className="detail-actions"
        onSubmit={(e) => {
          const a = auto.current;
          if (!a || !a.dirty()) return;
          e.preventDefault();
          void a.flush().then((ok) => { if (ok) doneRef.current?.requestSubmit(); });
        }}>
        <input type="hidden" name="id" value={task.id} />
        <input type="hidden" name="from" value={from} />
        <input type="hidden" name="done" value={task.done ? "false" : "true"} />
        <button className={task.done ? "btn big undo" : "btn big complete"} disabled={busy}>
          {task.done ? "Mark not done" : "✓ Mark complete"}
        </button>
      </form>
      <form action={delAction} className="detail-actions" onSubmit={(e) => { if (!confirm(`Delete "${task.title}"?`)) { e.preventDefault(); return; } auto.current?.stop(); }}>
        <input type="hidden" name="id" value={task.id} />
        <input type="hidden" name="from" value={from} />
        <button className="btn danger-link" disabled={busy}>Delete task</button>
      </form>
    </>
  );
}
