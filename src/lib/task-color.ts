// Per-task color resolution and display (pure; unit tested).
import { COLOR_CHOICES } from "./validate.ts";

export const COLOR_NAMES: Record<string, string> = {
  "#3b7bf6": "Blue", "#ec4f9a": "Pink", "#22a565": "Green", "#f5a524": "Orange", "#7b61ff": "Purple", "#e5484d": "Red",
};
export { COLOR_CHOICES };

/** Override wins; else the assignee's member color; Together (no assignee) -> null = split/neutral. */
export function resolveColor(override: string | null, assigneeId: string | null, memberColors: Map<string, string>): string | null {
  if (override) return override.toLowerCase();
  return assigneeId ? memberColors.get(assigneeId) ?? null : null;
}

export const colorName = (hex: string | null): string => (hex ? COLOR_NAMES[hex.toLowerCase()] ?? hex.toUpperCase() : "Together");

/** due_at -> values for <input type=date> / <input type=time> in tz. 23:59 (date-only) -> empty time. */
export function toLocalInputs(due: Date | null, tz: string): { date: string; time: string } {
  if (!due) return { date: "", time: "" };
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(due).map((x) => [x.type, x.value]),
  );
  const time = `${p.hour}:${p.minute}`;
  return { date: `${p.year}-${p.month}-${p.day}`, time: time === "23:59" ? "" : time };
}
