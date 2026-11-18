# Family To-Do task-alert scheduler

Scheduled-only Worker, `family-todo-task-alerts`, every five minutes UTC. POST + bearer auth matches the former GitHub caller. No public route, DB access, durable resources or paid features. 288 scheduled events/day; use only on Workers Free. Verify account plan before any deployment.

## Status

Live. This Worker has been the production task-alert scheduler since PR #45 (first successful run Nov 10, 2026,
4:50 PM PST). The GitHub workflow `.github/workflows/task-alerts.yml` is a manual fallback only: it runs only when
the repository variable `FAMILY_TODO_TASK_ALERTS` is `'true'`, and that variable must stay `false`.

Do not redeploy this Worker, change its trigger, or set or rotate `CRON_SECRET` (here or in Vercel) without Mike's
approval. Never put the secret in a command argument, repo file or log. Worker logs allowlisted counts only, never
raw bodies, headers, URLs, tasks or subscriptions.

The caller uses a 60s request timeout, up to two retries with 5s delays for network/transient HTTP errors, and refuses redirects. Disabled/malformed/non-200 results fail the invocation. This does not alter the app's 60-minute stale cutoff or replay old alerts.

## Local checks

From repo root: `unset DATABASE_URL; pnpm lint; pnpm typecheck; pnpm test`. Scheduler and HTTP handler tests mock all network/DB/push I/O. Never run production DB tests. `npm run dry-run` in this folder validates Wrangler packaging without deploying.
