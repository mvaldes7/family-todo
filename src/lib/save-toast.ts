/** Save-feedback toast for the task detail page: pure logic (mapping + coalescing), no React. */
export type ToastKind = "ok" | "error";
export type Toast = { kind: ToastKind; text: string; ms: number };

export const SAVED_TEXT = "Changes saved";
export const FAILED_TEXT = "Couldn't save. Try again.";
export const OK_MS = 2000;
export const ERROR_MS = 4500;

/** Map an action result ({ ok?, error? } from saveTaskAction / extrasAction) to a toast, or null for the initial/empty state. */
export function toastFor(result: { ok?: number; error?: string } | null | undefined): Toast | null {
  if (!result) return null;
  if (result.error) return { kind: "error", text: FAILED_TEXT, ms: ERROR_MS };
  if (result.ok) return { kind: "ok", text: SAVED_TEXT, ms: OK_MS };
  return null;
}

type Timers = { set: (fn: () => void, ms: number) => unknown; clear: (h: unknown) => void };
const realTimers: Timers = { set: (fn, ms) => setTimeout(fn, ms), clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>) };

/**
 * One toast at a time. Each show() replaces the current toast and restarts its timer, so a burst of
 * saves yields one "Changes saved" that stays ~2s after the last one. An error wins over a success
 * arriving while the error is still visible (a save in the same burst failed).
 */
export function createToastController(onChange: (t: Toast | null) => void, timers: Timers = realTimers) {
  let current: Toast | null = null;
  let handle: unknown = null;
  const hide = () => { handle = null; current = null; onChange(null); };
  return {
    show(t: Toast | null) {
      if (!t) return;
      if (current?.kind === "error" && t.kind === "ok") return;
      if (handle !== null) timers.clear(handle);
      current = t;
      onChange(t);
      handle = timers.set(hide, t.ms);
    },
    dispose() { if (handle !== null) timers.clear(handle); handle = null; },
    get current() { return current; },
  };
}

const EVENT = "ft:save-result";
/** Report a save result from any detail-page component; the mounted <SaveToast> picks it up. */
export function reportSave(result: { ok?: number; error?: string } | null | undefined) {
  const t = toastFor(result);
  if (t && typeof window !== "undefined") window.dispatchEvent(new CustomEvent<Toast>(EVENT, { detail: t }));
}
export const SAVE_EVENT = EVENT;

/** Pixels between the layout viewport's bottom and the visual viewport's bottom (iOS keyboard), never negative. */
export function keyboardLift(innerHeight: number, vvHeight: number, vvOffsetTop: number): number {
  return Math.max(0, Math.round(innerHeight - vvHeight - vvOffsetTop));
}
