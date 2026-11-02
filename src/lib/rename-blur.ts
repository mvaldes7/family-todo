/** Checklist rename commit logic (Enter or blur): pure, no React. */
export type RenameDecision = "save" | "revert" | "none";

/**
 * What a commit (Enter or blur) should do with the field's current value.
 * `lastSent` is the trimmed text already submitted (in flight or saved) for this item, so an
 * Enter followed by the blur it causes saves once.
 */
export function decideRename(value: string, saved: string, lastSent: string | null): RenameDecision {
  const t = value.trim();
  if (!t) return "revert";
  if (t === saved || t === lastSent) return "none";
  return "save";
}
