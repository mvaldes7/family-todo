// Alert gate: pure scheduling logic for the AlertGate Durable Object (no I/O, unit tested).
//
// The app pushes each family's upcoming alert fire times here on every task/alert write. The Durable Object's
// alarm wakes the app (and Neon) ONLY when one of those times is due. Idle time costs zero app/Neon requests.
// Stored per family: the opaque family id, one member user id (so the app can recompute the family's schedule
// under RLS after a run), and fire times (epoch ms). No task titles, no device data.

/** Must match CLAIM_WINDOW_MINUTES in src/lib/task-alerts.ts: older fire times are skipped by the app's claim. */
export const STALE_MS = 60 * 60_000;
/** Alarm fires this long after the due time, to absorb clock skew between Cloudflare and Vercel. */
export const GRACE_MS = 15_000;
/** Never call the app more often than this, whatever the schedule says. */
export const MIN_CALL_GAP_MS = 60_000;
/** Neon autosuspend delay assumed for budgeting (free plan default: 5 minutes). */
export const AUTOSUSPEND_MS = 5 * 60_000;
/**
 * Daily (UTC) budget of estimated Neon awake time caused by this gate. Each app call is charged the awake time it
 * adds: AUTOSUSPEND_MS for an isolated call, less when the previous call was recent. 60 min/day at 0.25 CU is
 * 0.25 CU-h/day = at most ~7.5 CU-h/month even in the worst case. Over budget, alerts wait for the next UTC day
 * (and past-stale ones are skipped, same as the app's 60-minute rule).
 */
export const DAILY_AWAKE_BUDGET_MS = 60 * 60_000;
/** Backoff after a failed app call (no tight retry loops). */
export const RETRY_BACKOFF_MS = [5, 10, 20, 40].map((m) => m * 60_000);
export const MAX_TIMES = 25;
export const MAX_FAMILIES = 500;
export const MAX_FAMILIES_PER_CALL = 50;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const USER_ID = /^[A-Za-z0-9_-]{1,128}$/;
const YEAR_MS = 366 * 24 * 60 * 60_000;

export const emptyState = () => ({ families: {}, lastClaimedThrough: 0, lastCallAt: 0, failures: 0, lastFailAt: 0, budgetDay: "", budgetUsedMs: 0 });

export const isFamilyId = (v) => typeof v === "string" && UUID.test(v);
export const isUserId = (v) => typeof v === "string" && USER_ID.test(v);
const utcDay = (ms) => new Date(ms).toISOString().slice(0, 10);
const nextUtcMidnight = (ms) => { const d = new Date(ms); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1); };

/**
 * Validates one family schedule (from the app's write path or its run response). Returns null when invalid.
 * Shape: { familyId, userId, computedAt (ms), times: ms[], truncated }.
 */
export function cleanSchedule(input, now) {
  if (!input || typeof input !== "object") return null;
  const { familyId, userId, computedAt, times, truncated } = input;
  if (!isFamilyId(familyId) || !isUserId(userId)) return null;
  if (!Number.isSafeInteger(computedAt) || Math.abs(computedAt - now) > 10 * 60_000) return null;
  if (!Array.isArray(times) || times.length > MAX_TIMES) return null;
  if (!times.every((t) => Number.isSafeInteger(t) && t > now - YEAR_MS && t < now + 5 * YEAR_MS)) return null;
  return { familyId: familyId.toLowerCase(), userId, computedAt, times: [...new Set(times)].sort((a, b) => a - b), truncated: truncated === true };
}

/** Times the app still has to act on: after the last claim (already processed) and not stale. */
const live = (times, state, now) => times.filter((t) => t > state.lastClaimedThrough && t > now - STALE_MS);

/** Replace a family's schedule (full snapshot, so a lost update self-heals on the next write). Older snapshots lose. */
export function applySchedule(state, s, now) {
  const prev = state.families[s.familyId];
  if (prev && prev.computedAt > s.computedAt) return state;
  const times = live(s.times, state, now);
  const families = { ...state.families };
  if (times.length) families[s.familyId] = { userId: s.userId, computedAt: s.computedAt, times, truncated: s.truncated };
  else delete families[s.familyId];
  if (!prev && Object.keys(families).length > MAX_FAMILIES) return state;
  return { ...state, families };
}

/** Drop stale times and empty families. */
export function prune(state, now) {
  const families = {};
  for (const [id, f] of Object.entries(state.families)) {
    const times = live(f.times, state, now);
    if (times.length) families[id] = { ...f, times };
  }
  return { ...state, families };
}

/** Families with a fire time at or before now (the only reason to ever call the app). */
export function dueFamilies(state, now) {
  return Object.entries(state.families)
    .filter(([, f]) => f.times.length && f.times[0] <= now)
    .sort((a, b) => a[1].times[0] - b[1].times[0])
    .slice(0, MAX_FAMILIES_PER_CALL)
    .map(([familyId, f]) => ({ familyId, userId: f.userId }));
}

const budgetUsed = (state, now) => (state.budgetDay === utcDay(now) ? state.budgetUsedMs : 0);
/** Estimated extra Neon awake time a call at `now` would cause. */
export const callCost = (state, now) => Math.min(AUTOSUSPEND_MS, Math.max(0, now - state.lastCallAt));

/** Why the app may not be called right now (null = allowed). */
export function blockedReason(state, now) {
  if (!dueFamilies(state, now).length) return "nothing-due";
  if (now - state.lastCallAt < MIN_CALL_GAP_MS) return "min-gap";
  if (state.failures > 0 && now - state.lastFailAt < RETRY_BACKOFF_MS[Math.min(state.failures, RETRY_BACKOFF_MS.length) - 1]) return "backoff";
  if (budgetUsed(state, now) + callCost(state, now) > DAILY_AWAKE_BUDGET_MS) return "budget";
  return null;
}

/** When the Durable Object alarm should next fire, or null for no alarm (nothing scheduled = zero activity). */
export function nextAlarmAt(state, now) {
  let earliest = Infinity;
  for (const f of Object.values(state.families)) if (f.times.length) earliest = Math.min(earliest, f.times[0]);
  if (earliest === Infinity) return null;
  let t = Math.max(earliest + GRACE_MS, state.lastCallAt + MIN_CALL_GAP_MS);
  if (state.failures > 0) t = Math.max(t, state.lastFailAt + RETRY_BACKOFF_MS[Math.min(state.failures, RETRY_BACKOFF_MS.length) - 1]);
  if (budgetUsed(state, Math.max(t, now)) + AUTOSUSPEND_MS > DAILY_AWAKE_BUDGET_MS) t = Math.max(t, nextUtcMidnight(Math.max(t, now)));
  return Math.max(t, now);
}

function charge(state, now) {
  const used = budgetUsed(state, now) + callCost(state, now);
  return { ...state, budgetDay: utcDay(now), budgetUsedMs: used, lastCallAt: now };
}

/**
 * After a successful app run. `claimedThrough` is the instant the app's claim covered (everything at or before it
 * was sent or deliberately skipped by the DB claim, which also dedupes). Recomputed schedules from the response
 * replace the woken families' entries; families without one just drop the handled times.
 */
export function recordSuccess(state, now, { claimedThrough, schedules = [] }) {
  let next = charge(state, now);
  const through = Number.isSafeInteger(claimedThrough) && Math.abs(claimedThrough - now) < 10 * 60_000 ? claimedThrough : now - GRACE_MS;
  next = { ...next, failures: 0, lastFailAt: 0, lastClaimedThrough: Math.max(state.lastClaimedThrough, through) };
  for (const raw of schedules) {
    const s = cleanSchedule(raw, now);
    if (s) next = applySchedule(next, s, now);
  }
  return prune(next, now);
}

/** After a failed app call: back off, charge the budget, keep the due times (until stale). */
export function recordFailure(state, now) {
  return prune({ ...charge(state, now), failures: state.failures + 1, lastFailAt: now }, now);
}

/** Counts-only status for logs and the authenticated status endpoint. Never ids. */
export function summarize(state, now) {
  return {
    families: Object.keys(state.families).length,
    pendingTimes: Object.values(state.families).reduce((n, f) => n + f.times.length, 0),
    nextAlarmAt: nextAlarmAt(state, now), failures: state.failures, budgetUsedMs: budgetUsed(state, now),
  };
}
