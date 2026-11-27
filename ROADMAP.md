# Family To-Do Roadmap

Family To-Do is a phone-first shared to-do app (PWA) for Mike and Emma. They can assign tasks to family members or
to "Together", add comments and checklists, set repeating tasks, color-code by person, sort tasks in a priority
matrix, and get push notifications. Production: https://family-todo-sable.vercel.app.

Stack: Next.js on Vercel (Hobby), Neon Postgres with Drizzle migrations, Google sign-in, Web Push, and a free
Cloudflare Worker that schedules task alerts.

Sources for this file: merged PRs, the README, `workers/task-alerts/README.md`, `drizzle/` migrations and recorded
product decisions. Items whose status could not be confirmed are marked **(status unclear)**.

## Shipped

Dates are merge dates (Pacific time). Database changes were shipped as separate migration-only PRs, each applied
with Mike's approval.

### Version 1 build (Oct 25, 2026)

- Scaffold and CI ([#1](https://github.com/mvaldes7/family-todo/pull/1)).
- Auth tables, families, invites and row-level security ([#2](https://github.com/mvaldes7/family-todo/pull/2)); Google sign-in, onboarding, invites and security headers ([#3](https://github.com/mvaldes7/family-todo/pull/3)).
- Lists and tasks with row-level security, the Lists tab and the add-task sheet ([#4](https://github.com/mvaldes7/family-todo/pull/4), [#5](https://github.com/mvaldes7/family-todo/pull/5)).
- My Tasks screen ([#6](https://github.com/mvaldes7/family-todo/pull/6)) and task detail screen ([#7](https://github.com/mvaldes7/family-todo/pull/7)).
- Repeating tasks ([#8](https://github.com/mvaldes7/family-todo/pull/8), migration 0003 [#9](https://github.com/mvaldes7/family-todo/pull/9)).
- Comments and checklist items ([#10](https://github.com/mvaldes7/family-todo/pull/10), migration 0004 [#11](https://github.com/mvaldes7/family-todo/pull/11)).
- Activity feed ([#13](https://github.com/mvaldes7/family-todo/pull/13), migration 0005 [#14](https://github.com/mvaldes7/family-todo/pull/14)).
- QA fixes for signed-out pages and 360px layouts ([#12](https://github.com/mvaldes7/family-todo/pull/12), [#15](https://github.com/mvaldes7/family-todo/pull/15)); Sign out on the Family page ([#16](https://github.com/mvaldes7/family-todo/pull/16)).

### Family, Today and priority matrix (Oct 26, 2026)

- Family management: rename the family, edit your own name and color, owner removes members (their tasks become Together) ([#17](https://github.com/mvaldes7/family-todo/pull/17), migration 0006 [#18](https://github.com/mvaldes7/family-todo/pull/18)).
- Repeat option when creating a task ([#19](https://github.com/mvaldes7/family-todo/pull/19)).
- Today view: overdue and due today with a peek at tomorrow; date sections in My Tasks ([#20](https://github.com/mvaldes7/family-todo/pull/20)).
- Per-person priority matrix (urgent x important quadrants) with an Urgent toggle ([#22](https://github.com/mvaldes7/family-todo/pull/22), migration 0007 [#21](https://github.com/mvaldes7/family-todo/pull/21)).
- Web Push notifications ([#24](https://github.com/mvaldes7/family-todo/pull/24), migration 0008 [#23](https://github.com/mvaldes7/family-todo/pull/23)) with a lock-screen privacy option to hide task details ([#26](https://github.com/mvaldes7/family-todo/pull/26), migration 0009 [#25](https://github.com/mvaldes7/family-todo/pull/25)).
- Sheets fit short windows; emoji picker for lists ([#27](https://github.com/mvaldes7/family-todo/pull/27)).

### QA fixes and UI Direction A (Oct 27 - Nov 2, 2026)

- Faster checklist entry: Enter submits, visible Add button ([#28](https://github.com/mvaldes7/family-todo/pull/28)).
- Fixes from the Oct 27 full QA pass: reopening a repeating task no longer leaves two open copies, long titles, rapid checklist adds, 360px, validation ([#29](https://github.com/mvaldes7/family-todo/pull/29)).
- UI Direction A: owner-color accent bars on cards ([#30](https://github.com/mvaldes7/family-todo/pull/30), [#31](https://github.com/mvaldes7/family-todo/pull/31)) and a thin progress ring around the header avatar ([#32](https://github.com/mvaldes7/family-todo/pull/32)).
- Task detail polish: save toast, plain title inputs, button hierarchy, checklist rename on blur, focus styles ([#33](https://github.com/mvaldes7/family-todo/pull/33)-[#37](https://github.com/mvaldes7/family-todo/pull/37)).
- My Tasks search; matrix sorted by due date with scrolling inside each quadrant ([#38](https://github.com/mvaldes7/family-todo/pull/38), [#40](https://github.com/mvaldes7/family-todo/pull/40)).
- Accent color follows the signed-in person's account color ([#39](https://github.com/mvaldes7/family-todo/pull/39)).

### Notifications and alerts (Nov 4 - 11, 2026)

- Daily 9 AM summary push of overdue and due-today tasks, via two Vercel Cron jobs (16:00 and 17:00 UTC) so it lands at 9 AM Pacific in both standard and daylight time ([#41](https://github.com/mvaldes7/family-todo/pull/41), migration 0010, Nov 4). Confirmed arriving Nov 10.
- Prominent back pill on task detail ([#42](https://github.com/mvaldes7/family-todo/pull/42), Nov 7).
- Per-task alerts in the style of Apple Calendar (for example 1 hour before), up to two per task, carried to the next occurrence of repeating tasks ([#43](https://github.com/mvaldes7/family-todo/pull/43), migration 0011 with the `tasks_alert_times` trigger, Nov 9); live Nov 9. Fix so the alert picker keeps the saved value after Save ([#44](https://github.com/mvaldes7/family-todo/pull/44), Nov 9).
- Task alerts moved from a GitHub Actions schedule (which skipped hours and missed an alert on Nov 10) to the free Cloudflare Worker `family-todo-task-alerts`, which calls `/api/cron/task-alerts` every 5 minutes. First successful run Nov 10, 4:50 PM PST. The GitHub workflow remains as a manual fallback only. Also adds sanitized delivery diagnostics ([#45](https://github.com/mvaldes7/family-todo/pull/45), Nov 11).

### Recent (Nov 15 - 16, 2026)

- Clear buttons (44px, no emoji) for the due date and time on task detail and the add-task sheet. Clearing the date also resets alerts to None and Repeat to Never; clearing only the time makes the task all-day ([#46](https://github.com/mvaldes7/family-todo/pull/46), Nov 15).
- Next.js 16.4.5 security upgrade, November 2026 advisories ([#47](https://github.com/mvaldes7/family-todo/pull/47), Nov 16).

## In progress

- Gated task alerts (Nov 27, 2026). The every-5-minute Worker cron kept Neon awake around the clock and used up the
  100 CU-hour free quota on Nov 27; the cron was removed that morning, pausing per-task alerts (daily summary
  unchanged). The fix: the app pushes each family's next alert times to a free SQLite-backed Durable Object, whose
  alarm wakes the app only when an alert is due. No DB migration. Needs Mike's approval to deploy (see the PR).

- List pages show older completed tasks in a collapsible Done section (this PR).

- Task title field and task detail header (Nov 27, 2026). The title on the add sheet and task detail is a soft
  rounded field tinted in the task owner's color, with a 2px focus ring; the add sheet's Add stays neutral until a
  title is typed. Task detail now uses the add sheet's header layout (back, "Edit task", Save) in a sticky bar that
  owns the top safe-area inset, so nothing sits under the iPhone clock and battery. The header avatar is hidden on
  task detail, and Save moved from the bottom of the page to the header.

## Planned / backlog

- Pre-existing `pnpm audit` findings in esbuild and minimatch, left out of scope in #47.
- The daily summary times are tuned for Pacific time; family members in other time zones would need more cron times (noted in #41).
- A view where each spouse can see the other's done and to-do tasks was in the original feature list. The matrix person toggle and My Tasks filters cover part of it **(status unclear)**.
- Confirm the #45 delivery diagnostics, including the expired-subscription count, are live in production **(status unclear)**.

## Decided against

- Supabase as the database; Neon was chosen instead (Oct 25).
- A separate "due-soon reminder" fixed at 1 hour before; per-task alerts replaced it (Nov 9).
- GitHub Actions as the task-alert scheduler; it is kept only as a manual fallback after the Cloudflare cutover (Nov 10).
- The expanded progress bar in the Today header; a thin ring replaced it (Oct 27).
- "Show more" buttons in the matrix quadrants; each quadrant scrolls instead (Nov 1).
- Email as a summary channel; Web Push was used because the app already had it and it is free (#41).

## Product principles

- Phone first: 44px touch targets, layouts tested down to 360px, works when installed to the home screen.
- Private family data: row-level security on every table, and lock-screen privacy for notifications. QA tests use a test family only.
- Free tiers only (Vercel Hobby, Neon free, Cloudflare Workers Free, Web Push).
- Notification features ship switched off; turning on sending is a separate, approved step.
- Consequential changes need Mike's explicit approval each time: merges, migrations, data changes, deploys, sends, and new accounts or cloud resources.
- No emojis in new UI. List emojis chosen by users (#27) are content, not UI.
