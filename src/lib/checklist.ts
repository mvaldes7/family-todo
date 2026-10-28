// Checklist/comment helpers (pure; unit tested).
import { ValidationError } from "./validate.ts";

export function cleanItemTitle(raw: unknown): string {
  const s = typeof raw === "string" ? raw.trim().replace(/\s+/g, " ") : "";
  if (!s) throw new ValidationError("Item can't be empty.");
  if (s.length > 200) throw new ValidationError("Item must be at most 200 characters.");
  return s;
}

export function cleanComment(raw: unknown): string {
  const s = typeof raw === "string" ? raw.trim() : "";
  if (!s) throw new ValidationError("Comment can't be empty.");
  if (s.length > 500) throw new ValidationError("Comment must be at most 500 characters.");
  return s;
}

/** "x of y" for task rows; null when there's no checklist. */
export function checklistLabel(done: number, total: number): string | null {
  return total > 0 ? `☑ ${done} of ${total}` : null;
}

/** Swap with the neighbour in direction dir; returns the new id order (unchanged at the ends / unknown id). */
export function moveItem(ids: string[], id: string, dir: -1 | 1): string[] {
  const i = ids.indexOf(id), j = i + dir;
  if (i < 0 || j < 0 || j >= ids.length) return ids;
  const out = [...ids];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

/** Comment timestamp in the family tz: "Oct 25, 9:41 PM". */
export function commentTime(at: Date, tz: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(at);
}

/** New-task sheet: checklist titles from the form -> cleaned, blanks dropped, at most 50 (the per-task cap). */
export function newChecklistTitles(raw: unknown[]): string[] {
  const out: string[] = [];
  for (const r of raw) {
    if (typeof r !== "string" || !r.trim()) continue;
    out.push(cleanItemTitle(r));
  }
  if (out.length > 50) throw new ValidationError("A checklist can have at most 50 items.");
  return out;
}
