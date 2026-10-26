// Display helpers (pure; unit tested).
const dayKey = (d: Date, tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

/** "Due 8:00 PM" today, "Due tomorrow 5:00 PM", "Due Fri 9:00 AM" this week, else "Due Oct 30". Date-only (23:59) omits the time. */
export function formatDue(due: Date, now: Date, tz: string): { text: string; overdue: boolean } {
  const overdue = due.getTime() < now.getTime();
  const time = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(due);
  const allDay = time === "11:59 PM";
  const t = allDay ? "" : ` ${time}`;
  const dDay = dayKey(due, tz);
  const days = Math.round((Date.parse(dDay) - Date.parse(dayKey(now, tz))) / 86_400_000);
  if (days === 0) return { text: overdue && !allDay ? `Overdue · today${t}` : allDay ? "Due today" : `Due${t}`, overdue };
  if (days === 1) return { text: `Due tomorrow${t}`, overdue };
  if (days < 0) return { text: days === -1 ? "Overdue · yesterday" : `Overdue · ${new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "short", day: "numeric" }).format(due)}`, overdue: true };
  if (days < 7) return { text: `Due ${new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short" }).format(due)}${t}`, overdue };
  return { text: `Due ${new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "short", day: "numeric" }).format(due)}`, overdue };
}

export const initial = (name: string) => (name.trim()[0] ?? "?").toUpperCase();
