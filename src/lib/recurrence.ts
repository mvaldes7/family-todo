// Repeat rules (pure; unit tested). Stored as tasks.repeat_unit + tasks.repeat_every.
import { ValidationError } from "./validate.ts";

export type RepeatUnit = "day" | "weekday" | "week" | "month";
export type Repeat = { unit: RepeatUnit; every: number } | null;
export const REPEAT_UNITS: RepeatUnit[] = ["day", "weekday", "week", "month"];
const PRESETS: Record<string, Repeat> = {
  daily: { unit: "day", every: 1 }, weekdays: { unit: "weekday", every: 1 },
  weekly: { unit: "week", every: 1 }, monthly: { unit: "month", every: 1 },
};

/** Select options shared by the add-task sheet and task detail (values understood by cleanRepeat). */
export const REPEAT_OPTIONS: readonly { value: string; label: string }[] = [
  { value: "none", label: "Never" }, { value: "daily", label: "Daily" }, { value: "weekdays", label: "Weekdays" },
  { value: "weekly", label: "Weekly" }, { value: "monthly", label: "Monthly" }, { value: "custom", label: "Custom…" },
];
export const CUSTOM_UNITS: readonly { value: "day" | "week" | "month"; label: string }[] = [
  { value: "day", label: "days" }, { value: "week", label: "weeks" }, { value: "month", label: "months" },
];

/** Form fields -> rule. repeat = none|daily|weekdays|weekly|monthly|custom; custom uses every (1-99) + unit (day|week|month). */
export function cleanRepeat(repeat: unknown, every?: unknown, unit?: unknown): Repeat {
  const r = typeof repeat === "string" ? repeat : "";
  if (r === "" || r === "none") return null;
  if (r in PRESETS) return PRESETS[r];
  if (r !== "custom") throw new ValidationError("Repeat option is invalid.");
  const n = Number(typeof every === "string" ? every.trim() : every);
  if (!Number.isInteger(n) || n < 1 || n > 99) throw new ValidationError("Repeat every must be 1–99.");
  if (unit !== "day" && unit !== "week" && unit !== "month") throw new ValidationError("Pick days, weeks or months.");
  return { unit, every: n };
}

/** Rule -> the form's select value (custom when it isn't a preset). */
export function repeatPreset(rule: Repeat): string {
  if (!rule) return "none";
  const hit = Object.entries(PRESETS).find(([, p]) => p!.unit === rule.unit && p!.every === rule.every);
  return hit ? hit[0] : "custom";
}

export function describeRepeat(rule: Repeat): string {
  if (!rule) return "Never";
  const p = repeatPreset(rule);
  if (p !== "custom") return p[0].toUpperCase() + p.slice(1);
  return `Every ${rule.every} ${rule.unit}s`;
}

const parse = (d: string) => { const [y, m, dd] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, dd)); };
const fmt = (d: Date) => d.toISOString().slice(0, 10);

function step(d: Date, rule: NonNullable<Repeat>): Date {
  const n = new Date(d);
  if (rule.unit === "day") n.setUTCDate(n.getUTCDate() + rule.every);
  else if (rule.unit === "week") n.setUTCDate(n.getUTCDate() + 7 * rule.every);
  else if (rule.unit === "weekday") {
    do n.setUTCDate(n.getUTCDate() + 1); while (n.getUTCDay() === 0 || n.getUTCDay() === 6);
  } else {
    // Monthly: same day of month, clamped to the month's last day (Jan 31 -> Feb 28).
    const day = n.getUTCDate();
    n.setUTCDate(1);
    n.setUTCMonth(n.getUTCMonth() + rule.every);
    const last = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth() + 1, 0)).getUTCDate();
    n.setUTCDate(Math.min(day, last));
  }
  return n;
}

/**
 * Next due date (YYYY-MM-DD, family-local). Steps at least once from the current due date
 * (or from today if none), then keeps stepping until it's today or later, so an overdue
 * repeating task doesn't spawn a backlog of past occurrences.
 */
export function nextDueDate(due: string | null, rule: NonNullable<Repeat>, today: string): string {
  let d = step(parse(due || today), rule);
  const t = parse(today);
  for (let i = 0; d < t && i < 5000; i++) d = step(d, rule);
  return fmt(d);
}
