// Daily 9 AM summary: pure logic (unit-tested). No I/O here.
import type { PushPayload } from "./push/payload.ts";

type Env = Record<string, string | undefined>;

export const DEFAULT_TIME_ZONE = "America/Los_Angeles";
/** Local hour the summary goes out. The DB claim (migration 0010) accepts SEND_HOUR..SEND_HOUR+2 for cron jitter. */
export const SEND_HOUR = 9;

/** Zones offered in the settings picker. Any valid IANA zone is accepted by the server. */
export const TIME_ZONES = [
  "America/Los_Angeles", "America/Denver", "America/Phoenix", "America/Chicago", "America/New_York",
  "America/Anchorage", "Pacific/Honolulu",
] as const;

export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== "string" || !tz || tz.length > 64) return false;
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; }
}

export const cleanTimeZone = (tz: unknown): string => (isValidTimeZone(tz) ? tz : DEFAULT_TIME_ZONE);

/** Local calendar date (YYYY-MM-DD) and hour (0-23) of `now` in `tz`. */
export function localParts(now: Date, tz: string): { date: string; hour: number } {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23",
  }).formatToParts(now).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}

/**
 * Mirrors the SQL claim in app.claim_daily_summaries(): due when local time is 9:00-11:59 and
 * nothing was sent yet for this local date. Two daily crons (16:00 and 17:00 UTC) cover 9 AM LA in PDT and PST;
 * whichever lands in the window first sends, the other is a no-op.
 */
export function isSummaryDue(now: Date, tz: string, lastSentOn: string | null, enabled = true): boolean {
  if (!enabled) return false;
  const { date, hour } = localParts(now, tz);
  return hour >= SEND_HOUR && hour <= SEND_HOUR + 2 && lastSentOn !== date;
}

type TaskLike = { title: string; assigneeId: string | null; dueAt: Date | null; completedAt?: Date | null };

/** Open tasks for this user (theirs or Together) that are overdue or due today in their zone. */
export function summarize(tasks: TaskLike[], userId: string, now: Date, tz: string) {
  const today = localParts(now, tz).date;
  const mine = tasks.filter((t) => !t.completedAt && t.dueAt && (t.assigneeId === userId || t.assigneeId === null));
  const overdue = mine.filter((t) => localParts(t.dueAt!, tz).date < today);
  const dueToday = mine.filter((t) => localParts(t.dueAt!, tz).date === today);
  return { overdue, dueToday };
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** Notification text, or null when there's nothing to say (no push on empty days). */
export function summaryPayload(s: { overdue: TaskLike[]; dueToday: TaskLike[] }): PushPayload | null {
  const n = s.overdue.length + s.dueToday.length;
  if (!n) return null;
  const parts = [s.dueToday.length ? `${plural(s.dueToday.length, "task")} due today` : "", s.overdue.length ? `${s.overdue.length} overdue` : ""].filter(Boolean);
  const titles = [...s.overdue, ...s.dueToday].slice(0, 3).map((t) => t.title).join(", ");
  const body = titles.length > 140 ? titles.slice(0, 139) + "…" : titles;
  return { title: `Good morning: ${parts.join(", ")}`, body, url: "/my-tasks" };
}

/** Sending is off unless DAILY_SUMMARY_SEND=1 (default off). */
export const isSummarySendEnabled = (env: Env = process.env) => env.DAILY_SUMMARY_SEND === "1";

/** Vercel Cron sends `Authorization: Bearer $CRON_SECRET`. No secret configured => always unauthorized. */
export function isCronAuthorized(header: string | null, env: Env = process.env): boolean {
  const secret = env.CRON_SECRET;
  return !!secret && header === `Bearer ${secret}`;
}
