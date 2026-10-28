// Priority (Eisenhower) matrix: placement by the urgent + important flags (pure; unit tested).
// Open tasks only. A person's matrix = tasks assigned to them plus Together tasks (same rule as My Tasks).
export type QuadrantKey = "do" | "plan" | "delegate" | "drop";
export const QUADRANTS: { key: QuadrantKey; n: number; label: string; hint: string }[] = [
  { key: "do", n: 1, label: "Urgent & important", hint: "Do first" },
  { key: "plan", n: 2, label: "Important, not urgent", hint: "Schedule" },
  { key: "delegate", n: 3, label: "Urgent, not important", hint: "Hand off" },
  { key: "drop", n: 4, label: "Neither", hint: "Later / drop" },
];

type Flagged = { important: boolean; isUrgent: boolean; completedAt: Date | null; assigneeId: string | null };

export function quadrantOf(t: { important: boolean; isUrgent: boolean }): QuadrantKey {
  if (t.isUrgent) return t.important ? "do" : "delegate";
  return t.important ? "plan" : "drop";
}

/** Open tasks for `who` (theirs + Together), split into the four quadrants, keeping input order. */
export function placeTasks<T extends Flagged>(tasks: T[], who: string): Record<QuadrantKey, T[]> {
  const out: Record<QuadrantKey, T[]> = { do: [], plan: [], delegate: [], drop: [] };
  for (const t of tasks) {
    if (t.completedAt) continue;
    if (t.assigneeId !== who && t.assigneeId !== null) continue;
    out[quadrantOf(t)].push(t);
  }
  return out;
}

/** ?who= must be a family member; anything else falls back to the signed-in user. */
export function pickPerson(raw: unknown, memberIds: string[], me: string): string {
  return typeof raw === "string" && memberIds.includes(raw) ? raw : me;
}

/** Matrix quadrant: the first `max` tiles unless expanded; `hidden` = how many the toggle reveals. */
export function visibleTiles<T>(tiles: T[], max: number, expanded: boolean): { shown: T[]; hidden: number } {
  const hidden = Math.max(0, tiles.length - max);
  return { shown: expanded || !hidden ? tiles : tiles.slice(0, max), hidden };
}
