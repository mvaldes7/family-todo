# Family To-Do task-alert scheduler

Scheduled-only Worker, `family-todo-task-alerts`, every five minutes UTC. POST + bearer auth matches the former GitHub caller. No public route, DB access, durable resources or paid features. 288 scheduled events/day; use only on Workers Free. Verify account plan before any deployment.

## Cutover gate (not completed by this PR)

Deployment is BLOCKED until the exact existing production CRON_SECRET is available from its authorized retained local artifact. Do not rotate it, decrypt Vercel secrets, use a placeholder or deploy just to probe authentication. GitHub's repository variable must stay true until a genuine scheduled Worker invocation returns HTTP 200 with `status: ok`.

1. `npm ci` in this folder. Confirm intended account with `npx wrangler whoami` and Free plan in Cloudflare. Set the intended account explicitly with `CLOUDFLARE_ACCOUNT_ID`.
2. `npm run dry-run`. Stage code with no active triggers first (a temporary ignored bootstrap config with `triggers.crons: []` and no `secrets.required` declaration), then pipe the known existing CRON_SECRET to `npx wrangler secret put CRON_SECRET` using protected stdin. Never use a literal secret argument, shell tracing, repo file or output. The secret command itself creates/deploys a version.
3. Deploy this checked-in config to enable `*/5 * * * *`. Do not hit the production endpoint manually or use a remote scheduled-event test.
4. Observe real events with `npx wrangler tail --format json`; allow up to 15 minutes for Cron Trigger propagation. Record scheduled and observed timestamps in PST. Require HTTP 200 and result.status=ok. Worker logs allowlisted counts only, never raw bodies, headers, URLs, tasks or subscriptions.
5. ONLY then: `gh variable set FAMILY_TODO_TASK_ALERTS --repo mvaldes7/family-todo --body false`. Verify with `gh variable get FAMILY_TODO_TASK_ALERTS --repo mvaldes7/family-todo`. The PR removes GitHub's schedule and keeps its separately gated manual dispatch. Do not merge until cutover is verified.

The caller uses a 60s request timeout, up to two retries with 5s delays for network/transient HTTP errors, and refuses redirects. Disabled/malformed/non-200 results fail the invocation. This does not alter the app's 60-minute stale cutoff or replay old alerts. `expired` counts are optional until app logging changes are merged/deployed separately; that Vercel deployment is not part of scheduler cutover approval.

## Local checks

From repo root: `unset DATABASE_URL; pnpm lint; pnpm typecheck; pnpm test`. Scheduler and HTTP handler tests mock all network/DB/push I/O. Never run production DB tests. `npm run dry-run` in this folder validates Wrangler packaging without deploying.
