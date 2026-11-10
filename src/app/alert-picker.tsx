"use client";
import { useState } from "react";
import { alertOptions } from "@/lib/task-alerts";

/**
 * Apple Calendar style Alert / Second Alert pickers. Shown only when the task has a due date; the options depend
 * on whether it has a time (offsets) or is all-day (9 AM on the day / days before). Submits `alert` and `alert2`.
 */
export function AlertPicker({ hasDate, hasTime, alert, alert2, layout }: {
  hasDate: boolean; hasTime: boolean; alert: string | null; alert2: string | null; layout: "row" | "label";
}) {
  const [a1, setA1] = useState(alert ?? "");
  const [a2, setA2] = useState(alert2 ?? "");
  if (!hasDate) return null;
  const opts = alertOptions(hasTime);
  const fits = (v: string) => opts.some((o) => o.value === v);
  const v1 = fits(a1) ? a1 : "", v2 = v1 && fits(a2) && a2 !== v1 ? a2 : "";
  const select = (name: string, label: string, value: string, set: (v: string) => void) => (
    <select name={name} value={value} onChange={(e) => set(e.target.value)} aria-label={label}>
      <option value="">None</option>
      {opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
  if (layout === "label") {
    return (
      <>
        <label>Alert{select("alert", "Alert", v1, setA1)}</label>
        {v1 ? <label>Second alert{select("alert2", "Second alert", v2, setA2)}</label> : null}
      </>
    );
  }
  return (
    <>
      <label className="row">
        <span className="k">Alert</span>
        <span className="v">{select("alert", "Alert", v1, setA1)}</span>
      </label>
      {v1 ? (
        <label className="row">
          <span className="k">Second alert</span>
          <span className="v">{select("alert2", "Second alert", v2, setA2)}</span>
        </label>
      ) : null}
    </>
  );
}
