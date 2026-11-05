"use client";
import { useState } from "react";
import { TIME_ZONES } from "@/lib/daily-summary";
import { setSummaryPrefsAction } from "./summary-actions";

/** Per-user 9 AM summary opt-out and time zone. Delivered as a push to this person's devices. */
export function SummaryToggle({ enabled, timeZone }: { enabled: boolean; timeZone: string }) {
  const [on, setOn] = useState(enabled);
  const [tz, setTz] = useState(timeZone);
  const [err, setErr] = useState("");
  const zones = (TIME_ZONES as readonly string[]).includes(tz) ? TIME_ZONES : [tz, ...TIME_ZONES];
  async function save(nextOn: boolean, nextTz: string) {
    const prev = [on, tz] as const;
    setOn(nextOn); setTz(nextTz); setErr("");
    const r = await setSummaryPrefsAction(nextOn, nextTz);
    if (r.error) { setOn(prev[0]); setTz(prev[1]); setErr(r.error); }
  }
  return (
    <>
      <label className="t">
        <span className="tx">Daily summary at 9 AM</span>
        <input type="checkbox" checked={on} onChange={(e) => save(e.target.checked, tz)} aria-label="Daily summary at 9 AM" />
      </label>
      <label className="t">
        <span className="tx">Time zone</span>
        <select value={tz} onChange={(e) => save(on, e.target.value)} aria-label="Time zone">
          {zones.map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}
        </select>
      </label>
      {err ? <p className="muted" role="alert">{err}</p> : null}
    </>
  );
}
