// Task detail autosave: pure logic (debounce, coalescing, serialized saves, flush, retry). No React; unit tested.
//
// The form is read lazily (read() returns its current snapshot as a string), so a burst of edits becomes one save of
// the latest state. Saves run one at a time on a single promise chain, so responses can't land out of order and an
// older snapshot can never overwrite a newer one. Edits made while a save is in flight are picked up by the same run.

/** `code: "auth"` = signed out or no longer in the family: not fixable by retrying, so no Retry. */
export type SaveResult = { ok?: number; error?: string; code?: "auth" };
export type AutosaveStatus =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved" }
  | { kind: "error"; message: string; retryable: boolean };

type Timers = { set: (fn: () => void, ms: number) => unknown; clear: (h: unknown) => void };
const realTimers: Timers = { set: (fn, ms) => setTimeout(fn, ms), clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>) };

/** Typing waits for a pause; picks, switches and dates save almost at once. */
export const TYPE_DELAY_MS = 900;
export const PICK_DELAY_MS = 250;
/** Longest Delete waits for an in-flight save to settle. */
export const ABANDON_TIMEOUT_MS = 4000;
export const NETWORK_ERROR = "Couldn't save. Check your connection and try again.";
/** Auth/family failures (mapped by the task actions; shown without Retry). */
export const SIGNED_OUT_TEXT = "You're signed out. Sign in again, then redo this change.";
export const NO_FAMILY_TEXT = "You're no longer in this family, so this change can't be saved.";

/** Debounce for an edit from this kind of control. */
export function delayFor(el: { tagName: string; type?: string } | null): number {
  if (!el) return PICK_DELAY_MS;
  if (el.tagName === "TEXTAREA") return TYPE_DELAY_MS;
  if (el.tagName === "INPUT" && ["text", "number", "search", ""].includes(el.type ?? "")) return TYPE_DELAY_MS;
  return PICK_DELAY_MS;
}

export function createAutosave(opts: {
  /** Current form snapshot (stable string for equal content). */
  read: () => string;
  /** Persist a snapshot. Resolves { error } for validation problems; rejects for network/server failures. */
  save: (snapshot: string) => Promise<SaveResult>;
  /** Snapshot that is already persisted (the page's initial state). */
  initial: string;
  onStatus?: (s: AutosaveStatus) => void;
  onSaved?: (snapshot: string) => void;
  timers?: Timers;
}) {
  const timers = opts.timers ?? realTimers;
  let saved = opts.initial;
  let rejected: string | null = null; // snapshot the server refused (validation); not re-sent until it changes or Retry
  let timer: unknown = null;
  let busy = 0;
  let stopped = false;
  let frozen: string | null = null; // while Complete runs: the exact state to persist; later DOM changes are ignored
  const current = () => frozen ?? opts.read();
  let status: AutosaveStatus = { kind: "idle" };
  let chain: Promise<boolean> = Promise.resolve(true);
  const set = (s: AutosaveStatus) => { status = s; opts.onStatus?.(s); };

  async function runOnce(): Promise<boolean> {
    for (;;) {
      if (stopped) return true;
      const snap = current();
      if (snap === saved) { if (status.kind === "error") set({ kind: "saved" }); return true; }
      if (snap === rejected) return false;
      set({ kind: "saving" });
      try {
        const res = await opts.save(snap);
        // Validation and auth/family failures: the message says what to do; retrying the same request can't help.
        if (res && res.error) { rejected = snap; set({ kind: "error", message: res.error, retryable: false }); return false; }
        saved = snap; rejected = null;
        opts.onSaved?.(snap);
        set({ kind: "saved" });
        // Loop: anything typed while this save was in flight goes out next, in order.
      } catch {
        failures++;
        set({ kind: "error", message: NETWORK_ERROR, retryable: true });
        return false;
      }
    }
  }

  // A network failure ends every save request queued before it (they'd only re-send the same edits); the next edit,
  // flush or Retry after the failure tries again.
  let failures = 0;
  function pump(): Promise<boolean> {
    busy++;
    const seen = failures;
    const run = () => (failures !== seen ? false : runOnce());
    chain = chain.then(run, run).finally(() => { busy--; });
    return chain;
  }

  const clearTimer = () => { if (timer !== null) { timers.clear(timer); timer = null; } };

  return {
    /** An edit happened: save the latest state after `ms` of quiet. */
    schedule(ms: number) {
      if (stopped || frozen !== null) return;
      clearTimer();
      timer = timers.set(() => { timer = null; void pump(); }, ms);
    },
    /** Save now (navigation, Enter, blur, pagehide). Resolves true when everything on screen is persisted. */
    flush(): Promise<boolean> { clearTimer(); return pump(); },
    /** Retry after an error, including re-sending a snapshot the server refused. */
    retry(): Promise<boolean> { rejected = null; clearTimer(); return pump(); },
    /** Unsaved or in-flight work exists. */
    dirty(): boolean { return !stopped && (timer !== null || busy > 0 || current() !== saved); },
    /** Stop now: no pending or future saves (leaving without saving). */
    stop() { stopped = true; clearTimer(); },
    /**
     * Complete is starting: persist exactly what is on screen now, then stop, so nothing can land on the completed
     * row afterwards and the repeat copy sees the latest fields. Resolves false (and keeps autosave running) if the
     * save failed, so Complete must not proceed.
     */
    async finish(): Promise<boolean> {
      clearTimer();
      frozen = opts.read();
      const ok = await pump();
      frozen = null;
      if (ok) stopped = true;
      return ok;
    },
    /** Delete is starting: drop pending edits and wait until any in-flight save has settled. */
    async abandon(timeoutMs = ABANDON_TIMEOUT_MS): Promise<void> {
      stopped = true; clearTimer();
      // Bounded: a hung save must not block Delete forever (a late save on a deleted row just fails).
      let h: unknown = null;
      await Promise.race([
        chain.catch(() => true),
        new Promise<void>((r) => { h = timers.set(r, timeoutMs); }),
      ]);
      if (h !== null) timers.clear(h);
    },
    /** Complete/Delete finished or failed and the page stays: start autosaving again from what is on screen. */
    resume() { stopped = false; frozen = null; rejected = null; saved = opts.read(); },
    get status() { return status; },
    get saved() { return saved; },
  };
}

/**
 * Form snapshot reader that remembers the last snapshot it produced. After unmount React has already detached the
 * form ref, so the swipe-back flush still gets the latest state instead of "".
 */
export function createSnapshotReader<F>(getForm: () => F | null, serialize: (form: F) => string): () => string {
  let last = "";
  return () => {
    const f = getForm();
    if (f) last = serialize(f);
    return last;
  };
}

/** Same-document link the autosave should hold until saved (not new tab, download, modified click, hash or other origin). */
export function shouldHoldLink(
  a: { href: string; target?: string; hasDownload?: boolean },
  ev: { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; defaultPrevented: boolean },
  here: string,
): boolean {
  if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return false;
  if ((a.target && a.target !== "_self") || a.hasDownload) return false;
  let to: URL, cur: URL;
  try { to = new URL(a.href, here); cur = new URL(here); } catch { return false; }
  if (to.origin !== cur.origin) return false;
  if (to.pathname === cur.pathname && to.search === cur.search) return false; // hash-only / same page
  return true;
}
