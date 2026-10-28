// Today page date sections (pure; unit tested). Days are compared as YYYY-MM-DD keys in the
// family timezone (same helpers as My Tasks), so DST changes never move a task between days.
// Weeks run Monday-Sunday.
import { addDays, dayKey, weekBounds } from "./my-tasks.ts";
// Used by the Today page (overdue + today only, with a tomorrow peek) and My Tasks (all six sections).

export type SectionKey = "overdue" | "today" | "week" | "next" | "later" | "none";
export const SECTION_ORDER: SectionKey[] = ["overdue", "today", "week", "next", "later", "none"];
const LABELS: Record<SectionKey, string> = {
  overdue: "Overdue", today: "Today", week: "This week", next: "Next week", later: "Later", none: "No due date",
};

type Datelike = { dueAt: Date | null; completedAt: Date | null };
export type Section<T> = { key: SectionKey; label: string; range: string | null; tasks: T[] };

/**
 * Which section a task belongs in.
 * - Open tasks due on an earlier day -> Overdue. Due earlier *today* stays in Today (the row says "Overdue · today").
 * - Done tasks (the page shows the last 24h) are never Overdue: an overdue task you just finished shows under Today.
 * - This week = the days after today up to Sunday (empty on Sunday); Next week = the following Mon-Sun.
 */
export function sectionFor(t: Datelike, now: Date, tz: string): SectionKey {
  if (!t.dueAt) return "none";
  const today = dayKey(now, tz);
  const day = dayKey(t.dueAt, tz);
  if (day < today) return t.completedAt ? "today" : "overdue";
  if (day === today) return "today";
  const { end } = weekBounds(now, tz);
  if (day <= end) return "week";
  if (day <= addDays(end, 7)) return "next";
  return "later";
}

const md = (key: string) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" }).format(new Date(key + "T12:00:00Z"));
const wd = (key: string) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short" }).format(new Date(key + "T12:00:00Z"));

/** Sub-label with the dates a section covers (e.g. "Tue–Sun", "Nov 2–8"); null when not useful. */
export function sectionRange(key: SectionKey, now: Date, tz: string): string | null {
  const today = dayKey(now, tz);
  const { end } = weekBounds(now, tz);
  if (key === "week") { const s = addDays(today, 1); return s === end ? wd(end) : `${wd(s)}–${wd(end)}`; }
  if (key === "next") {
    const s = addDays(end, 1), e = addDays(end, 7);
    return s.slice(0, 7) === e.slice(0, 7) ? `${md(s)}–${e.slice(8).replace(/^0/, "")}` : `${md(s)} – ${md(e)}`;
  }
  if (key === "later") return `after ${md(addDays(end, 7))}`;
  return null;
}

/** Split tasks into sections in SECTION_ORDER, keeping each task's input order; empty sections dropped. */
export function sectionize<T extends Datelike>(tasks: T[], now: Date, tz: string): Section<T>[] {
  const by = new Map<SectionKey, T[]>(SECTION_ORDER.map((k) => [k, []]));
  for (const t of tasks) by.get(sectionFor(t, now, tz))!.push(t);
  return SECTION_ORDER.filter((k) => by.get(k)!.length).map((k) => ({ key: k, label: LABELS[k], range: sectionRange(k, now, tz), tasks: by.get(k)! }));
}

/**
 * Today page: overdue + due today for the whole family. `due` = open tasks overdue or due today, plus
 * tasks due today/overdue that were checked off (the 24h window) so check-offs stay visible.
 * When nothing open is overdue or due today, `peek` holds up to `peekMax` open tasks due tomorrow
 * (calendar day after today in tz, so Sunday rolls to Monday and DST days are handled).
 */
export function todayView<T extends Datelike>(tasks: T[], now: Date, tz: string, peekMax = 3): {
  due: T[]; overdue: number; dueToday: number; done: number; peek: T[]; tomorrowCount: number;
} {
  const due: T[] = [];
  let overdue = 0, dueToday = 0, done = 0;
  for (const t of tasks) {
    const s = sectionFor(t, now, tz);
    if (s !== "overdue" && s !== "today") continue;
    due.push(t);
    if (t.completedAt) done++;
    else if (s === "overdue") overdue++;
    else dueToday++;
  }
  let peek: T[] = [], tomorrowCount = 0;
  if (overdue + dueToday === 0) {
    const tomorrow = addDays(dayKey(now, tz), 1);
    const all = tasks.filter((t) => !t.completedAt && t.dueAt && dayKey(t.dueAt, tz) === tomorrow);
    tomorrowCount = all.length;
    peek = all.slice(0, peekMax);
  }
  return { due, overdue, dueToday, done, peek, tomorrowCount };
}

/** Today header: "1 overdue · 2 due today · 1 done". Counts only what the page lists. */
export function countsLine(c: { overdue: number; dueToday: number; done: number }): string {
  return [c.overdue ? `${c.overdue} overdue` : null, `${c.dueToday} due today`, c.done ? `${c.done} done` : null].filter(Boolean).join(" · ");
}

/** My Tasks header: "5 to do · 1 overdue". */
export function todoLine(tasks: Datelike[], now: Date, tz: string): string {
  const open = tasks.filter((t) => !t.completedAt);
  const od = open.filter((t) => sectionFor(t, now, tz) === "overdue").length;
  return [`${open.length} to do`, od ? `${od} overdue` : null].filter(Boolean).join(" · ");
}

/** The family's IANA zone, or America/Los_Angeles if it's missing or unknown. */
export function safeTimeZone(tz: unknown): string {
  if (typeof tz === "string" && tz) {
    try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return tz; } catch { /* fall through */ }
  }
  return "America/Los_Angeles";
}

export type ProgressSeg = "done" | "over" | "todo";
export type HeaderStats = {
  overdue: number; todo: number; done: number; total: number; pct: number;
  /** Segmented progress line, in order done → overdue → rest. One entry per task up to `maxSegs`, else proportional runs. */
  segments: { kind: ProgressSeg; weight: number }[];
};

/**
 * Today header numbers, all from the same todayView counts (so "2 overdue 5 to do 2 done", "2/9",
 * the ring and the progress line always agree). pct is 0-100, rounded.
 */
export function headerStats(c: { overdue: number; dueToday: number; done: number }, maxSegs = 12): HeaderStats {
  const overdue = Math.max(0, c.overdue), todo = Math.max(0, c.dueToday), done = Math.max(0, c.done);
  const total = overdue + todo + done;
  const pct = total ? Math.round((done / total) * 100) : 0;
  const runs: [ProgressSeg, number][] = [["done", done], ["over", overdue], ["todo", todo]];
  const segments = total <= maxSegs
    ? runs.flatMap(([kind, n]) => Array.from({ length: n }, () => ({ kind, weight: 1 })))
    : runs.filter(([, n]) => n > 0).map(([kind, n]) => ({ kind, weight: n }));
  return { overdue, todo, done, total, pct, segments };
}

/** Header avatar ring geometry (SVG, 44px box around the 34px avatar: 2px gap, 3px stroke). */
export const RING = { size: 44, r: 20.5, stroke: 3 } as const;
/** Progress arc dash for a 0-100 pct on a pathLength=100 circle; null means track only. */
export function ringArc(pct: number): { dasharray: string } | null {
  const p = Math.min(100, Math.max(0, Math.round(Number.isFinite(pct) ? pct : 0)));
  if (p === 0) return null;
  return { dasharray: p === 100 ? "100 0" : `${p} 100` };
}
