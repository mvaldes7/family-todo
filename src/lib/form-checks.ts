// Client-side form checks (pure; unit tested). Server validation stays authoritative.

/** Message for a blank (empty or whitespace-only) required text field, else null. */
export function blankError(raw: unknown, label: string): string | null {
  return typeof raw === "string" && raw.trim() ? null : `${label} can't be empty.`;
}

/** Counter text once a field is near its limit ("187/200"), else null. */
export function nearLimit(len: number, max: number, from = Math.floor(max * 0.9)): string | null {
  return len >= from ? `${len}/${max}` : null;
}

/** True when the add field holds something worth saving (not empty / only whitespace). */
export function canAddItem(raw: string): boolean {
  return raw.trim().length > 0;
}
