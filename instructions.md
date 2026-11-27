# Family To-Do contributor instructions

This file is the source of truth for anyone working in this repo, human or AI: builders, reviewers and any tool
that reads or changes the code. `AGENTS.md` and `CLAUDE.md` only point here.

Related docs: `ROADMAP.md` (what shipped and what is planned), `README.md`, `workers/task-alerts/README.md`
(the alert scheduler Worker).

Precedence: if this file, another doc, the code, or the applied database disagree, the code and the files in
`drizzle/` with `drizzle/meta/_journal.json` win. drizzle-kit's default journal is `drizzle.__drizzle_migrations`;
whether that table exists in production has not been verified **(unclear)**. Fix the doc in the same PR as you
notice it, and say so in the PR description. Anything marked **(unclear)** below has not been verified.

## 1. What it is

A phone-first shared to-do app (installable PWA) for Mike and Emma's family. Members sign in with Google, join a
family by invite, and share lists and tasks. Tasks can be assigned to a person or to "Together", repeat, carry
comments and checklists, have up to two alerts, and be sorted in a per-person priority matrix. Notifications are
Web Push: immediate event pushes (a task assigned to you, a Together task completed, a new comment), a daily 9 AM
Pacific summary, and per-task alerts. Production: https://family-todo-sable.vercel.app.

Family data is private. Every family-data table is protected by row-level security, and the app reaches the
database only as a restricted role.

## 2. Stack and layout

| Area | What | Where |
|---|---|---|
| Framework | Next.js 16.4.5 (App Router), React 19.3, TypeScript | `src/app` |
| Runtime | Node 24, pnpm 10.33.4 (`packageManager` in `package.json`) | |
| Auth | Better Auth (Drizzle adapter) with Google sign-in | `src/lib/server/auth*.ts`, `src/app/api/auth/[...all]` |
| Database | Neon Postgres; schema and migrations with Drizzle (`drizzle-kit`); queries through `pg` | `src/db/schema.ts`, `drizzle/`, `drizzle.config.ts` |
| Data access | `withFamily()` / `withSessionUser()` take identity from the session and run inside `withUser()` | `src/lib/server/data.ts`, `src/db/with-user.ts` |
| Push | `web-push`, payloads and lock-screen redaction, recipients | `src/lib/push/`, `src/lib/server/push.ts` |
| Daily summary | Vercel Cron at 16:00 and 17:00 UTC calls `/api/cron/daily-summary` | `vercel.json`, `src/lib/daily-summary.ts`, `src/lib/server/daily-summary*.ts` |
| Task alerts | Gated: task writes push each family's next fire times to the `AlertGate` Durable Object in Cloudflare Worker `family-todo-task-alerts`; its alarm calls `/api/cron/task-alerts` only when an alert is due (no cron, no polling). Paused in prod since Nov 27, 2026 (Neon quota) until the gated Worker ships | `workers/task-alerts/`, `src/lib/alert-gate.ts`, `src/lib/server/alert-gate*.ts`, `src/lib/task-alerts.ts`, `src/lib/server/task-alerts*.ts` |
| Pages | `/` (Today), `/my-tasks`, `/matrix`, `/lists`, `/tasks/[id]`, `/activity`, `/family`, `/invite`, `/onboarding`, `/sign-in` | `src/app` |
| Hosting | Vercel (Hobby), production deploys from `main` | |
| CI | GitHub Actions: `checks` (lint, typecheck, unit, build) and `db (migrations + RLS tests)` on throwaway Postgres 17 | `.github/workflows/ci.yml` |
| Other workflows | `migrate-prod.yml` (manual production migrations), `task-alerts.yml` (manual fallback only) | `.github/workflows/` |

## 3. Local setup and commands

1. `pnpm install` (Node 24).
2. Copy `.env.example` to `.env.local` and fill in the names it lists: `DATABASE_URL`, `DATABASE_URL_UNPOOLED`,
   `APP_RW_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and the
   `VAPID_*` keys for push. Point them at a local or throwaway database, never production. Never commit
   `.env.local` or paste values into PRs, issues or chat.
3. `pnpm dev`.

**Warning.** In Vercel, `DATABASE_URL` and `DATABASE_URL_UNPOOLED` are single entries shared by Production,
Preview and Development (per `vercel env ls` on Nov 17, 2026; values not read). If you `vercel env pull`, those values point at the production database, and
`pnpm db:migrate` or `pnpm test:db` would then run against production. Unset them (or replace them with a local
URL) before running either command.

| Command | What it does |
|---|---|
| `pnpm lint` | ESLint, including the data-access boundary (below) |
| `pnpm typecheck` | Type check |
| `pnpm test` | Unit tests (`tests/unit/*.test.mjs`); no network or database |
| `pnpm test:db` | `drizzle-kit migrate`, then `tests/db/*.test.mjs` one at a time against `DATABASE_URL`. Throwaway database only |
| `pnpm build` | Production build |
| `pnpm db:generate` | Generate a migration from `src/db/schema.ts` |
| `pnpm db:migrate` | Apply migrations to `DATABASE_URL_UNPOOLED` (or `DATABASE_URL`). Local use only; production goes through the workflow in section 4 |

## 4. How work flows

- **PRs only.** Every change goes through a pull request from a branch. No direct pushes to `main`.
- **Merging.** Agents that write or review code never merge. The coordinating agent (Product Lead) merges only after
  Mike explicitly approves that PR at its current head, using `gh pr merge --squash --match-head-commit <sha>` so a
  later push cannot slip in.
- **CI must be green** before asking for a merge.
- **Merging is a production release.** Vercel deploys `main` to production automatically.
- **Previews.** Per `vercel env ls` (Nov 17, 2026), `APP_RW_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
  `BETTER_AUTH_URL`, `CRON_SECRET` and the two send flags are set for Production only, so sign-in and data pages
  do not work on preview deployments (`BETTER_AUTH_URL` would fall back to `VERCEL_BRANCH_URL` or `VERCEL_URL`,
  `src/lib/config.ts`). The `VAPID_*` keys are set for Preview and Production. But
  `DATABASE_URL` and `DATABASE_URL_UNPOOLED` in Preview point at the same database as production; per-preview Neon
  branches were not observed **(unclear)**. Treat anything that runs on a preview as able to touch production data.
- **Migrations.** Database changes ship as their own migration-only PR, before the code that uses them. Never edit
  a migration that has been applied; add a new one. Production migrations run only through the "Migrate prod"
  workflow (`migrate-prod.yml`). Its real gate is manual dispatch plus the typed confirmation plus main-only; the
  `production` environment has no enforced required reviewer (that may need GitHub Pro). Running it is a separate
  action from merging and needs Mike's approval each time.
- **Task-alert fallback.** `task-alerts.yml` runs only when the repository variable `FAMILY_TODO_TASK_ALERTS` is
  `'true'`. It must stay `false`; the Cloudflare Worker is the production scheduler.
- **Neon budget: never poll.** Neon free is 100 CU-hours/month; a request every 5 minutes keeps compute awake 24/7
  (~6 CU-h/day) and exhausted it on Nov 27, 2026. Nothing may call the app or DB on a fixed short schedule. Task
  alerts go through the alert gate (`workers/task-alerts/README.md`); `wrangler.jsonc` keeps `"crons": []` and CI
  fails if a cron is added. Any new write path that changes alert fire times must use `withFamilyAlertWrite()`.
- **Feature flags.** The two cron pipelines are off unless `DAILY_SUMMARY_SEND=1` or `TASK_ALERTS_SEND=1`.
  Immediate Web Push (task assigned, a Together task completed, a new comment) is not gated by those flags;
  `notifyLater()` (`src/lib/server/push.ts`) sends whenever the `VAPID_*` keys are set. Do not point local or
  preview `APP_RW_URL` or VAPID keys at production. New notification paths need a flag and Mike's approval before
  they can send.
- **Data.** QA uses a test family only. No changes to real family data without Mike's approval.
- **Keep docs current.** When a PR changes behavior, setup or rules, update `README.md`, `ROADMAP.md` or this file
  in the same PR.
- **PR descriptions** say what changed, why, how it was tested, and list any migration, flag or env step with its
  approval status. No screenshots needed; a link and a short summary.

## 5. Product rules

These are Mike's decisions; change them only on his say-so.

- **Assignees.** A task belongs to a family member or to "Together". When an owner removes a member, that member's
  tasks become Together.
- **Today and My Tasks** are grouped into Overdue, Today, This week (the rest of the Monday-to-Sunday week), Next
  week, Later and No due date, with each person's tasks grouped inside each section.
- **List pages** keep tasks completed in the last 24 hours in the active list, and show older completions in a Done
  section (newest first, 20 at a time).
- **Repeating tasks.** Completing one creates the next occurrence, dated today or later so an overdue task does
  not spawn a backlog; reopening must never leave two open copies.
  Alerts carry to the next occurrence.
- **Due dates.** Clearing the date resets alerts to None and Repeat to Never; clearing only the time makes the
  task all-day.
- **Alerts.** Up to two per task, relative to the due time, in the style of Apple Calendar.
- **Daily summary.** Overdue and due-today tasks at 9 AM Pacific; the two cron times cover standard and daylight
  time.
- **Colors.** Each person has an account color; card accent bars follow the task owner's color and the app accent
  follows the signed-in person's color.

## 6. Design rules

- Phone first: touch targets at least 44px, layouts that work down to 360px wide, safe-area aware when installed.
- No emoji in UI chrome. List emoji chosen by users are content and stay.
- Sheets must fit short windows; long titles must wrap or clip cleanly.
- Use the existing CSS variables in `src/app/globals.css` (including `--accent`) instead of new colors.

## 7. Security and privacy

- **Secrets.** Name env vars, never their values. Do not log tokens, push subscriptions, task text or request
  bodies. The Worker logs allowlisted counts only.
- **Restricted role.** The app connects with `APP_RW_URL` as `app_rw` (created `NOLOGIN NOBYPASSRLS` in
  migration 0001; login is set out of band). `assertRestrictedRole` refuses a superuser, a `BYPASSRLS` role or the
  table owner. Never point the app at the owner connection.
- **RLS.** Every family-data table has RLS. The Better Auth tables (`user`, `session`, `account`, `verification`)
  do not; `app_rw` has plain DML on those, scoped by the auth library. `withUser()` runs each request in one
  transaction with `app.user_id` set, and the policies use it. New family-data tables need both column-level grants
  and policies, with tests in `tests/db/`.
- **Data-access boundary.** Outside `src/lib/server/` and `src/db/`, code may not import `pg`, the server db
  module or `withUser()`; use `withFamily()` or `withSessionUser()` from `@/lib/server/data`, which take identity
  from the session. ESLint enforces this.
- **Cron endpoints** require `Authorization: Bearer` with `CRON_SECRET`; with no secret configured they always
  refuse.
- **Lock-screen privacy.** Notification text stays short, and members who hide details get generic text
  (`src/lib/push/payload.ts`).
- **SQL functions.** Existing `SECURITY DEFINER` functions (in migrations 0001, 0002, 0006, 0008, 0009, 0010, 0011)
  set `search_path = pg_catalog, public`, `REVOKE ALL ... FROM PUBLIC`, and `GRANT EXECUTE` only to `app_rw` (the
  alert-times trigger function gets no grant). `CREATE ON SCHEMA public` is never explicitly revoked in the
  migrations, so a `public` entry in a definer's `search_path` is a weaker guarantee than it looks. New functions:
  prefer `SECURITY INVOKER`; a new definer should use `search_path = ''` (or `pg_catalog` only) with every name
  schema-qualified; revoke from `PUBLIC`, grant only `app_rw`, and add a `tests/db/` test proving the grants.
- **Tests stay offline.** Unit tests and the Worker tests mock all network, database and push I/O; the db tests use
  real Postgres in CI with `web-push` mocked. Never run tests against production.

## 8. Constraints

- Free tiers only: Vercel Hobby, Neon free, Cloudflare Workers Free, Web Push. No paid services.
- No new accounts or cloud resources, env var changes, Worker deploys or secret changes without Mike's approval.
- Do not deploy, merge, run production migrations, turn on sending or write data without explicit approval of
  that action.

## 9. Review checklist

- [ ] CI green; `pnpm lint`, `pnpm typecheck` and `pnpm test` pass locally.
- [ ] New tables, columns and functions follow section 7, with RLS and grant tests in `tests/db/`.
- [ ] No applied migration edited; migrations are in their own PR; any migration, flag or env step is listed with
      its approval status.
- [ ] UI works at 360px with 44px targets; no emoji in UI chrome.
- [ ] Notification changes respect lock-screen privacy; new notification paths are behind a flag that ships off.
- [ ] No secrets, env values or family data in code, docs, logs or the PR.
- [ ] Docs updated where behavior or setup changed.

## 10. Decided against

See `ROADMAP.md` for dates and context.

- Supabase as the database (Neon chosen).
- A fixed one-hour due-soon reminder (per-task alerts replaced it).
- GitHub Actions as the alert scheduler (kept only as a manual fallback).
- Email as a summary channel (Web Push is used).
- The expanded Today progress bar (thin avatar ring instead) and "Show more" buttons in the matrix (quadrants scroll).
