"use client";
import { useState } from "react";
import { setTaskAlertsAction } from "./alerts-actions";

/** Per-user switch for task alerts (the Alert set on a task). Delivered as a push to this person's devices. */
export function TaskAlertsToggle({ enabled }: { enabled: boolean }) {
  const [on, setOn] = useState(enabled);
  const [err, setErr] = useState("");
  async function save(next: boolean) {
    setOn(next); setErr("");
    const r = await setTaskAlertsAction(next);
    if (r.error) { setOn(!next); setErr(r.error); }
  }
  return (
    <>
      <label className="t">
        <span className="tx">Task alerts</span>
        <input type="checkbox" checked={on} onChange={(e) => save(e.target.checked)} aria-label="Task alerts" />
      </label>
      {err ? <p className="muted" role="alert">{err}</p> : null}
    </>
  );
}
