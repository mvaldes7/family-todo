// Per-task alerts (Apple Calendar style): pure logic, unit tested. No I/O here.
// The DB is authoritative: app.task_alert_at() (migration 0011) computes fire times on every task write;
// alertFireAt() mirrors it for tests and display.
import { formatDue } from "./format.ts";
import type { PushPayload } from "./push/payload.ts";

type Env = Record<string, string | undefined>;

export type AlertCode = "at" | "5m" | "15m" | "30m" | "1h" | "2h" | "1d" | "2d" | "day";

/** Options when the task has a due time. */
export const TIMED_ALERTS: { value: AlertCode; label: string }[] = [
  { value: "at", label: "At time of task" },
  { value: "5m", label: "5 minutes before" },
  { value: "15m", label: "15 minutes before" },
  { value: "30m", label: "30 minutes before" },
  { value: "1h", label: "1 hour before" },
  { value: "2h", label: "2 hours before" },
  { value: "1d", label: "1 day before" },
  { value: "2d", label: "2 days before" },
];

/** Options for all-day tasks (date, no time): 9 AM local. */
export const ALL_DAY_ALERTS: { value: AlertCode; label: string }[] = [
  { value: "day", label: "On day (9 AM)" },
  { value: "1d", label: "1 day before (9 AM)" },
  { value: "2d", label: "2 days before (9 AM)" },
];

export const ALL_DAY_ALERT_HOUR = 9;
/** Alerts whose fire time is older than this when the scheduler runs are skipped, not sent late. */
export const CLAIM_WINDOW_MINUTES = 60;

const TIMED = new Set(TIMED_ALERTS.map((o) => o.value));
const ALL_DAY = new Set(ALL_DAY_ALERTS.map((o) => o.value));

export const alertOptions = (hasTime: boolean) => (hasTime ? TIMED_ALERTS : ALL_DAY_ALERTS);

/**
 * Validates the picker values for a task. No due date -> no alerts. A code that doesn't fit the task kind
 * (switched between timed and all-day) is dropped rather than rejected. A second alert needs a first, and
 * a duplicate second alert is dropped.
 */
export function cleanAlerts(alert: unknown, alert2: unknown, due: { date: string; time: string } | null): { alert: AlertCode | null; alert2: AlertCode | null } {
  if (!due?.date) return { alert: null, alert2: null };
  const ok = due.time ? TIMED : ALL_DAY;
  const pick = (v: unknown) => (typeof v === "string" && ok.has(v as AlertCode) ? (v as AlertCode) : null);
  const a1 = pick(alert), a2 = pick(alert2);
  if (!a1) return { alert: a2, alert2: null };
  return { alert: a1, alert2: a2 && a2 !== a1 ? a2 : null };
}

/** UTC offset (ms) of tz at instant t. */
function tzOffset(t: number, tz: string): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(t / 1000) * 1000;
}

/** Local wall-clock (Y, M, D, h, m) in tz -> instant. Same rule as Postgres `timestamp AT TIME ZONE tz`. */
export function zonedToUtc(y: number, mo: number, d: number, h: number, mi: number, tz: string): Date {
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const off1 = tzOffset(guess - tzOffset(guess, tz), tz);
  return new Date(guess - off1);
}

function localParts(t: Date, tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).formatToParts(t).map((x) => [x.type, x.value]));
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour, mi: +p.minute };
}

export const isAllDay = (due: Date, tz: string) => { const p = localParts(due, tz); return p.h === 23 && p.mi === 59; };

const MINUTES: Partial<Record<AlertCode, number>> = { at: 0, "5m": 5, "15m": 15, "30m": 30, "1h": 60, "2h": 120 };
const DAYS: Partial<Record<AlertCode, number>> = { day: 0, "1d": 1, "2d": 2 };

/** When an alert fires, or null if it never does. Mirrors app.task_alert_at(). */
export function alertFireAt(due: Date | null, code: string | null, tz: string): Date | null {
  if (!due || !code) return null;
  const p = localParts(due, tz);
  if (p.h === 23 && p.mi === 59) {
    const days = DAYS[code as AlertCode];
    return days === undefined ? null : zonedToUtc(p.y, p.mo, p.d - days, ALL_DAY_ALERT_HOUR, 0, tz);
  }
  const mins = MINUTES[code as AlertCode];
  if (mins !== undefined) return new Date(due.getTime() - mins * 60_000);
  if (code === "1d" || code === "2d") return zonedToUtc(p.y, p.mo, p.d - (code === "1d" ? 1 : 2), p.h, p.mi, tz);
  return null;
}

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

/** Notification text: task title + due time; tapping opens the task. */
export function taskAlertPayload(t: { taskId: string; title: string; dueAt: Date }, now: Date, tz: string): PushPayload {
  return { title: clip(t.title, 80), body: formatDue(t.dueAt, now, tz).text, url: `/tasks/${t.taskId}` };
}

/**
 * Declarative Web Push (RFC 8030 magic value): on iOS/iPadOS 18.4+ and Safari the browser shows this itself and
 * opens `navigate` on tap (Home Screen apps ignore navigation from notificationclick). Other browsers run
 * public/sw.js, which reads `notification` (or the legacy flat fields) and opens the same URL.
 */
export function declarativePayload(p: PushPayload, origin: string) {
  const navigate = new URL(p.url, origin).href;
  return {
    web_push: 8030,
    notification: { title: p.title, body: p.body, navigate, lang: "en-US", dir: "ltr", silent: false, tag: `task-alert:${p.url}` },
    // Legacy fields for any older service worker still installed.
    title: p.title, body: p.body, url: p.url,
  };
}

/** Sending is off unless TASK_ALERTS_SEND=1 (default off). */
export const isTaskAlertsSendEnabled = (env: Env = process.env) => env.TASK_ALERTS_SEND === "1";
