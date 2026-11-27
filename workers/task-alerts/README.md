# Family To-Do task-alert scheduler (gated)

Worker `family-todo-task-alerts` with one SQLite-backed Durable Object, `AlertGate` (Workers Free). It calls the
app's `/api/cron/task-alerts` **only when an alert is due**. With nothing due there is no alarm, no cron and no
request to the app, so Neon can suspend.

## Why

The original version (PR #45) called the app every 5 minutes. Each call woke Neon, and with a 5-minute autosuspend
Neon never slept: ~24 h/day at 0.25 CU = ~6 CU-h/day, which used up the 100 CU-h/month free plan on Nov 27, 2026.
The cron was removed in prod at 10:54 AM PT that day (see `/workspace/family-todo-notes/` on the ops box).

## How it works

1. **Writes.** Every task create/edit/complete/reopen/delete, repeat, list delete, alert-pref toggle and member
   removal runs through `withFamilyAlertWrite()` (`src/lib/server/data.ts`). After commit, `after()` computes the
   family's next unsent fire times (DB is the source of truth: `tasks.alert_at` / `alert2_at` from the 0011 trigger,
   open tasks, recipient opted in; up to 25) and POSTs the full snapshot to `POST /v1/schedule`.
2. **Gate.** The Durable Object stores per family `{ userId, computedAt, times[] }` (opaque ids and epoch ms only,
   no titles) and sets its single alarm to the earliest time + 15 s.
3. **Alarm.** When a time is due, it POSTs `{ families: [{ familyId, userId }] }` to the app (bearer `CRON_SECRET`,
   60 s timeout, 2 in-request retries, no redirects). The app runs the existing global claim
   (`app.claim_task_alerts`: atomic, at most once per alert, 60-minute stale cutoff), then recomputes each woken or
   claimed family's schedule as a member (RLS) and returns it with `claimedThrough`. The gate replaces those
   schedules and drops everything at or before `claimedThrough`, then sets the next alarm (or none).

Self-heal and seeding: any signed-in page/action (`withFamily()`) and the daily summary trigger a throttled
(15 min per family per server instance) re-sync while the DB is already awake. Every sync is a full snapshot, so a
lost write is repaired by the next one.

### Safety rules (all in `gate.mjs`, tested in `tests/unit/task-alerts-gate.test.mjs`)

- `callTaskAlerts()` refuses to run without a non-empty due-family list. `scheduled()` is inert: if a cron is ever
  re-added (dashboard, API or config) it only logs. `wrangler.jsonc` has `"crons": []`, which also makes a deploy
  remove any leftover cron, and CI fails if a cron is added there.
- Late or duplicate alarms: overdue alerts up to 60 min are sent once (DB claim dedupes); older are dropped without
  calling the app. Fire times at or before the last claim are never re-armed (an unsendable no-device alert can't
  loop).
- Failures: backoff 5/10/20/40 min, never throws (no platform retry storms); stale times drop after 60 min.
- At most one app call per 60 s; calls a few seconds apart coalesce.
- Daily budget: estimated Neon awake time caused by the gate is capped at 60 min per UTC day (12 isolated wakes,
  more if clustered) = at most 0.25 CU-h/day. Over budget, alerts wait for the next UTC day.
- `TASK_ALERTS_SEND` off: the app replies `disabled`, the gate consumes the due time (no retries), and the app does
  not sync schedules at all.

## Config

- Worker: `CRON_SECRET` secret (existing), `TASK_ALERTS_URL` var (pinned to production), DO binding `ALERT_GATE`
  with migration `v1` (`new_sqlite_classes`), `workers_dev: true` so the app can reach `/v1/schedule`.
- App (Vercel): `TASK_ALERT_GATE_URL` = the Worker's `https://family-todo-task-alerts.<subdomain>.workers.dev`
  origin (allowlisted pattern; the secret is never sent elsewhere), plus existing `CRON_SECRET`, `TASK_ALERTS_SEND`.
  Unset = no gate sync.
- `GET /v1/status` (bearer `CRON_SECRET`) returns counts only: families, pending times, next alarm, failures,
  budget used. It never touches the app or Neon.

Do not deploy this Worker, change its triggers, or set or rotate `CRON_SECRET` (here or in Vercel) without Mike's
approval. Never put the secret in a command argument, repo file or log. Logs carry counts only, never ids, bodies,
headers, URLs, tasks or subscriptions.

## Local checks

From repo root: `unset DATABASE_URL; pnpm lint; pnpm typecheck; pnpm test`. All network/DB/push I/O is mocked.
Never run production DB tests. `npm run dry-run` in this folder validates Wrangler packaging without deploying.
