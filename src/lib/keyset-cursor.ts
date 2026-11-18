// Keyset cursor "<iso>_<uuid>" for newest-first pages (created_at or completed_at plus id).
import { isUuid } from "./validate.ts";

/** Cursor of the last row shown; the next page is strictly older. */
export function parseCursor(raw: unknown): { at: string; id: string } | null {
  if (typeof raw !== "string") return null;
  const i = raw.lastIndexOf("_");
  const at = raw.slice(0, i), id = raw.slice(i + 1);
  if (i < 0 || !isUuid(id) || !/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(at) || Number.isNaN(Date.parse(at))) return null;
  return { at, id };
}

export const makeCursor = (at: Date, id: string) => `${at.toISOString()}_${id}`;
