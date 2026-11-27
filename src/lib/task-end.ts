// Task detail Complete / Delete flows: pure logic (no React, no Next), unit tested in tests/unit/task-end.test.mjs.
// Both lock the page (setEnding) and settle autosave first. Whatever happens next, including a thrown server action
// (network, 500), the page is unlocked again and autosave resumes, except when Delete succeeds and navigates away.

export type EndResult = { error?: string; code?: "auth" } | undefined | void;
export type EndError = { message: string; retry: "done" | "delete" | null };
type Auto = { finish(): Promise<boolean>; abandon(): Promise<void>; resume(): void };
type Deps = {
  auto: Auto;
  call: () => Promise<EndResult>;
  setEnding: (v: "done" | "delete" | null) => void;
  setError: (e: EndError | null) => void;
};

export const COMPLETE_FAILED = "Couldn't complete. Check your connection and try again.";
export const DELETE_FAILED = "Couldn't delete. Check your connection and try again.";

/** Validation and auth/family results carry their own message; retrying the same request can't fix them. */
const resultError = (res: EndResult): EndError | null => (res && res.error ? { message: res.error, retry: null } : null);

/**
 * Complete: save exactly what's on screen and stop autosave (finish), then complete. If finish() fails, nothing is
 * completed and autosave keeps running (its own error shows). Once finish() succeeded, the page always unlocks and
 * autosave resumes, even if the action throws.
 */
export async function runComplete({ auto, call, setEnding, setError }: Deps): Promise<void> {
  setEnding("done"); setError(null);
  if (!(await auto.finish())) { setEnding(null); return; }
  try {
    setError(resultError(await call()));
  } catch {
    setError({ message: COMPLETE_FAILED, retry: "done" });
  } finally {
    auto.resume();
    setEnding(null);
  }
}

/**
 * Delete: drop pending edits and wait (bounded) for any in-flight save, then delete. A successful delete redirects:
 * Next rejects the action promise with its redirect error, which `rethrow` (Next's unstable_rethrow) re-throws so
 * Next's RedirectBoundary navigates; the page stays locked while it leaves. Any other failure unlocks and resumes.
 */
export async function runDelete({ auto, call, setEnding, setError, rethrow }: Deps & { rethrow: (e: unknown) => void }): Promise<void> {
  setEnding("delete"); setError(null);
  await auto.abandon();
  let res: EndResult;
  try {
    res = await call();
  } catch (e) {
    rethrow(e); // redirect (success) or notFound: let Next handle it
    auto.resume(); setEnding(null);
    setError({ message: DELETE_FAILED, retry: "delete" });
    return;
  }
  const err = resultError(res);
  if (err) { auto.resume(); setEnding(null); setError(err); }
}
