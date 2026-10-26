// My Tasks: person + range filtering and date labels, all in the family's timezone (pure; unit tested).
// Days are compared as "YYYY-MM-DD" keys in the family timezone, so DST shifts never move a task
// between days. Week = Monday-Sunday (matches the mockup: "This week" on a Tue shows Thu/Sat, done "Mon").
export type Range = "today" | "week" | "all";
export const RANGES: { key: Range; label: string }[] = [
  { key: "today", label: "Today" }, { key: "week", label: "This week" }, { key: "all", label: "All" },
];
export const EVERYONE = "everyone";

type Datelike = { dueAt: Date | null; completedAt: Date | null; assigneeId: string | null };

/** Default (no/unknown param) is All, so every section shows; ?range=today and ?range=week still work. */
export const parseRange = (raw: unknown): Range => (raw === "today" || raw === "week" ? raw : "all");

export function dayKey(d: Date, tz: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** Calendar arithmetic on a day key (UTC noon, so no DST). */
export function addDays(key: string, n: number): string {
  const d = new Date(key + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Monday and Sunday of the week containing `now` in tz. */
export function weekBounds(now: Date, tz: string): { start: string; end: string } {
  const today = dayKey(now, tz);
  const dow = new Date(today + "T12:00:00Z").getUTCDay(); // 0 = Sun
  const start = addDays(today, -((dow + 6) % 7));
  return { start, end: addDays(start, 6) };
}

/** Person filter: a member sees their own tasks plus Together (null) tasks; Everyone sees all. */
export function forPerson<T extends Datelike>(tasks: T[], who: string): T[] {
  return who === EVERYONE ? tasks : tasks.filter((t) => t.assigneeId === who || t.assigneeId === null);
}

/**
 * To Do: open tasks due by the end of the range (overdue included in Today and This week).
 * Tasks with no due date only show under All. Done: completed within the range, newest first.
 */
export function bucket<T extends Datelike>(tasks: T[], range: Range, now: Date, tz: string): { todo: T[]; done: T[] } {
  const today = dayKey(now, tz);
  const { start, end } = weekBounds(now, tz);
  const dueBy = range === "today" ? today : end;
  const doneFrom = range === "today" ? today : start;
  const todo = tasks.filter((t) => !t.completedAt && (range === "all" || (t.dueAt !== null && dayKey(t.dueAt, tz) <= dueBy)));
  const done = tasks
    .filter((t) => t.completedAt && (range === "all" || dayKey(t.completedAt, tz) >= doneFrom))
    .sort((a, b) => b.completedAt!.getTime() - a.completedAt!.getTime());
  return { todo, done };
}

/** Short day label like the mockup: "Today", "Today 8 PM", "Tomorrow", "Thu", "Oct 30"; red when overdue or due today (all-day). */
export function shortDay(d: Date, now: Date, tz: string, withTime: boolean): { text: string; urgent: boolean } {
  const key = dayKey(d, tz);
  const today = dayKey(now, tz);
  const diff = Math.round((Date.parse(key) - Date.parse(today)) / 86_400_000);
  const time = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(d).replace(":00", "");
  const allDay = time === "11:59 PM";
  const t = withTime && !allDay ? ` ${time}` : "";
  let text: string;
  if (diff === 0) text = "Today";
  else if (diff === 1) text = "Tomorrow";
  else if (diff === -1) text = "Yesterday";
  else if (Math.abs(diff) < 7 && (diff > 0 ? key <= weekBounds(now, tz).end : key >= weekBounds(now, tz).start)) text = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short" }).format(d);
  else text = new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "short", day: "numeric" }).format(d);
  const urgent = withTime && (d.getTime() < now.getTime() || (diff === 0 && allDay));
  return { text: text + t, urgent };
}
