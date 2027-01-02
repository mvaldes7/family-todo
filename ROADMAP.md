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

### Late November (Nov 18 - 27, 2026)

- List pages show older completed tasks in a collapsible Done section ([#52](https://github.com/mvaldes7/family-todo/pull/52), Nov 18).
- Scrolled titles stay out from under the iOS status bar ([#53](https://github.com/mvaldes7/family-todo/pull/53), Nov 21).
- Gated task alerts ([#54](https://github.com/mvaldes7/family-todo/pull/54), merged Nov 27, 11:28 AM PST; fully deployed Nov 27). The
  every-5-minute Worker cron kept Neon awake around the clock and used up the 100 CU-hour free quota on Nov 27; the
  cron was removed that morning, pausing per-task alerts (daily summary unchanged). With #54 the app pushes each
  family's next alert times to a free SQLite-backed Durable Object whose alarm wakes the app only when an alert is
  due. No DB migration. Deployed with Mike's OK: the `family-todo-task-alerts` Worker (version `0674921d`, with the
  `AlertGate` Durable Object and no cron triggers) at 11:30 AM PST, `TASK_ALERT_GATE_URL` set in Vercel Production,
  and the app redeployed (Ready about 11:31 AM PST). Remaining follow-up is under Planned.
- Task title field and task detail header ([#55](https://github.com/mvaldes7/family-todo/pull/55), Nov 27). The title on the add sheet and
  task detail is a soft rounded field tinted in the task owner's color; the add sheet's Add stays neutral until a title
  is typed. Task detail uses the add sheet's header layout in a sticky bar that owns the top safe-area inset; the
  header avatar is hidden there.

### Agent workflow (Dec 19, 2026)

- **Single-PR roadmap and deploy-log workflow** (Done, this PR): updates the "After a work item ships: roadmap and deploy log" checklist in `AGENTS.md`. Completed items are marked Done directly in the feature PR's `ROADMAP.md`, instead of "in review" followed by a second PR, so merging syncs Plane to Done. Release-log entries are folded into the next regular PR instead of a standalone docs-only PR after every release, and no second follow-up PR is opened just to flip statuses or log a release. Mike: "just go ahead and create a PR to update all the projects now" (Dec 19, 2026, relayed by Product Lead). Docs only.

### Documentation (Dec 30, 2026)

- **Add DESIGN.md for the current visual system** (Done, this PR): documents the colors, typography, layout, components, motion and accessibility from the existing code, moves the design rules from `instructions.md` into `DESIGN.md`, and points `AGENTS.md`, `CLAUDE.md` and `instructions.md` to it. Visual reference recorded in `DESIGN.md`: Things (Dec 30, 2026). Docs only.

### Earlier UI audit and agent rules (Nov 27 - Dec 10, 2026)

- UI audit PR 1, "Forms and keyboard" ([#56](https://github.com/mvaldes7/family-todo/pull/56), merged Nov 27, 2026). Task detail autosaves every
  field (full autosave chosen for H5; the header Save button became a save status with Retry), Enter in a list rename
  saves instead of deleting, 16px inputs so iOS doesn't zoom, and the add sheet follows the iOS keyboard. Details in
  the UI audit plan below.

- **Agent rules: roadmap and deploy log after a work item ships** (Done, [#57](https://github.com/mvaldes7/family-todo/pull/57), merged Dec 10, 2026): adds the "After a work item ships: roadmap and deploy log" checklist to `AGENTS.md` and a pointer in `CLAUDE.md`, so agents keep `ROADMAP.md` statuses current and log each merge-to-main production release here. Mike: "yes" (to adding the same rules to the other app repos; relayed by Product Lead). Docs only.

### Task management

- **Swipe-to-delete task rows** (Done, [#62](https://github.com/mvaldes7/family-todo/pull/62)): swiping a task row left reveals a Delete button; the task is removed only after the user activates it.

- **Swipe-to-delete follow-ups** (Done, [#63](https://github.com/mvaldes7/family-todo/pull/63)): follow-up to #62. After a delete, focus moves to the next row, or to the previous row when the deleted row was last, or to "Add task" when no rows remain, and a polite live region announces "Task deleted" (QA L1). Escape on a focused Delete closes the row and returns focus to that row's title (QA L2). Only one row can be open at a time. Tapping an open row closes it instead of opening its details. On desktop with a mouse or trackpad, a small SVG delete icon appears on row hover or keyboard focus; it has a 44px target and the accessible name `Delete "<title>"`, deletes in one click like the swipe's Delete button, and is hidden on touch devices. Reduced motion is respected through the global reduced-motion rule. Mike: "yes" (to "one small follow-up PR: fix the two focus issues, make opening one row close the others, make tapping an open row close it, and add a small delete icon that appears on hover for desktop."; relayed by Product Lead, Jan 1, 2027). Undo: after a delete from the swipe Delete or the desktop trash icon, the row is hidden and a "Task deleted · Undo" toast shows for about 6 seconds; Undo cancels the delete, so the task and all its data stay exactly as they were, and focus returns to the restored row. The delete is committed when the window ends, when another row is deleted, or when the user navigates to another page in the app. Only the most recent delete can be undone. No schema change. Mike: "have builder implement an undo now" (Jan 1, 2027, relayed by Product Lead). Reliability and keyboard follow-up: hiding or closing the page, or leaving by Back or a typed URL, now commits the pending delete through an authenticated, same-origin, idempotent route, and a committed delete can no longer be undone after a reload or back/forward restore. Ctrl+Z or Cmd+Z undoes the latest delete during the window, and the announcement names the shortcut.

## In progress

## UI audit plan (Nov 27, 2026)

A full UI audit of the app against the web-interface-guidelines and make-interfaces-feel-better skills: 26 findings
(5 High, 7 Medium, 14 Low), batched into three PRs. None of them touch the DB, env vars, migrations or deploys.
Measured in Chrome at 390x844, 360x740, 844x390 and 1280x800 against a local fake-data copy; live prod was checked on
the public sign-in page only.

### PR 1: Forms and keyboard: Done, merged Nov 27, 2026 ([#56](https://github.com/mvaldes7/family-todo/pull/56))

Full autosave was chosen for H5 (instead of a discard prompt).
Architect approved it (REV-058); its four follow-ups are folded in: the swipe-back save keeps the last snapshot,
Complete and Delete lock the form and finish or drop autosave first, only errors and Retry are announced, and
signed-out or removed-from-family failures show a sign-in message with no Retry.
REV-059: if Complete or Delete fails (network or server error), the page unlocks, autosave resumes and the error shows
with Retry; a successful Delete still navigates away.

- **H4 (High):** Pressing Enter while renaming a list triggered Delete (the first submit button). Delete is now `type="button"`.
- **H5 (High):** Task detail dropped unsaved edits without warning. Now every field autosaves and edits are flushed before leaving.
- **H2 (High):** Task detail Due date/time and Notes were under 16px, so iOS zoomed on focus. Now 16px.
- **M1 (Medium):** No `scroll-padding-top`, so focused fields could sit under the sticky task header (REV-057).
- **M2 (Medium):** The add sheet relied on `interactive-widget`/`dvh` for the iOS keyboard, which iOS ignores. Now tracks `visualViewport`.
- **L1 (Low):** Stale comment at `globals.css:104` about the back pill and the top inset (REV-057).
- **L9 (Low):** Comments had no Cmd/Ctrl+Enter; Post and list Add had no pending label.

### PR 2: Tap targets and safe areas: planned

- **H1 (High):** Daily controls under 44px on iPhone: range chips, person switcher and chip, list Edit and row link, back links, add sheet Cancel, Who radios and Important/Urgent rows, checklist Move up/down/Delete.
- **M3 (Medium):** Near-miss targets at 40-42px (`.btn.sm`, search field, row checkbox, person switcher).
- **M4 (Medium):** Dead zones in task and list rows (only the text is tappable).
- **L2 (Low):** `.safe-top` and `.task-hd` live under `.shell` (REV-057).
- **L3 (Low):** Landscape left/right safe-area insets are unused, so edge tabs sit under the sensor housing (REV-057).
- **L10 (Low):** "Older activity" is an inline `<a class="btn sm">`.
- **L14 (Low):** `touch-action: manipulation` and tap highlight are set only on a few controls.

### PR 3: Contrast, icons and polish: planned (after Mike's decisions below)

- **H3 (High):** Text contrast below WCAG AA (row meta, section labels, tab labels, overdue text, Mark complete).
- **M5 (Medium):** Emoji in UI chrome: the Important star becomes an inline SVG.
- **M6 (Medium):** White label on the account accent is 3.93:1 for 15-17px bold buttons.
- **M7 (Medium):** Every page has the same `<title>`.
- **L4 (Low):** Leftover `.title-in` rule makes checklist "Add item" 20px; dead CSS from #55.
- **L5 (Low):** No skip link; desktop Tab order goes through every task before the nav.
- **L6 (Low):** Focus indicators are inconsistent.
- **L7 (Low):** No hover states on desktop; the tab bar spans the full 1280px width.
- **L8 (Low):** Text glyphs as icons (tab bar, checklist, plus) become SVGs.
- **L11 (Low):** Color swatches are announced as hex codes; the Matrix person menu has no Esc.
- **L12 (Low):** Section labels aren't headings; small typographic polish (tabular numbers, text wrapping).
- **L13 (Low):** Small contrast and theming leftovers ("Saved" green, back-pill text, `theme-color`).

### Decisions needed from Mike before PR 3

- **M6 button contrast:** (A) raise the white-label threshold to 4.5:1, so light accents get dark text; (B) fill
  buttons with a darker shade of the account color, keeping white labels (the audit leans toward B); or (C) keep as is and document
  it as an accepted deviation.
- **L13 `theme-color`:** change it from blue `#3b7bf6` to the page background `#f7f7fb`. This changes the browser
  toolbar color in Safari and Chrome, not the installed app's status bar.
- (Decided Nov 27: H5 is full autosave, not a discard prompt.)

### Architect's REV-057 follow-ups from #55

- M1 and L1 in PR 1; L2 and L3 in PR 2.

### Needs a real iPhone check

Chromium has no iOS safe-area insets or on-screen keyboard, so these can only be confirmed on a device:

- Add sheet with the keyboard up: focusing Notes and the checklist field keeps them visible above the keyboard (M2).
- Task detail Notes and Due date/time no longer zoom the page on focus (H2).
- Task detail header (status and Retry) and focused fields stay clear of the clock and battery (M1, safe area).
- Autosave on iOS: edit Notes, then swipe back or switch apps right away; the edit is there when you reopen (H5).
- Landscape: edge tabs and controls clear the side insets (L3, PR 2).
- 44px targets feel right on the checklist row at 360px (H1, PR 2).

## Planned / backlog

- Task alerts follow-up for #54: alerts resume once the Neon compute quota resets (about Nov 30, 4 PM PST / Dec 1 UTC).
  After the app syncs, do a read-only check that the Worker's `/v1/schedule` calls get 200 (not 401).
- Re-invite Emma: her invites expired on Nov 2.
- Optional cleanup (needs Mike's OK): remove the stray `miggyman7` user and the "Our Family" family.

- Pre-existing `pnpm audit` findings in esbuild and minimatch, left out of scope in #47.
- The daily summary times are tuned for Pacific time; family members in other time zones would need more cron times (noted in #41).
- A view where each spouse can see the other's done and to-do tasks was in the original feature list. The matrix person toggle and My Tasks filters cover part of it **(status unclear)**.
- Confirm the #45 delivery diagnostics, including the expired-subscription count, are live in production **(status unclear)**.
### Design fixes from DESIGN.md (Dec 30, 2026)

- **Define consistent type, spacing and radius scales** (Planned). `src/app/globals.css` has no type, spacing or radius scale. Font sizes are set per component, including half pixels such as 12.5px and 15.5px; gaps include 3, 4, 6, 8, 10, 12 and 14px; radii include 9, 10, 11, 12, 14, 16, 18, 20 and 22px. Define shared scales and move these rules onto them. See `DESIGN.md`. Mike: "curb watch should remain light only. Add all other feedback as roadmap fixes" (Dec 30, 2026, relayed by Product Lead).

- **Replace hard-coded colors with color tokens** (Planned). Move repeated literal colors in `src/app/globals.css` to tokens: white `#fff` for cards and fields, dividers `#f0eff5`, field borders `#e2e0ec`, errors `#e5484d`, and secondary text colors `#77748a`, `#5f5c72` and `#9a97ab` alongside `--muted`. The `theme` object in `src/lib/theme.ts` also repeats palette colors, and some of its quadrant colors differ from the CSS. Keep personal accent colors. See `DESIGN.md`. Mike: "curb watch should remain light only. Add all other feedback as roadmap fixes" (Dec 30, 2026, relayed by Product Lead).

- **Increase controls under 44px to at least 44px** (Planned). In `src/app/globals.css`: color swatches `.swatch` are 36 by 36px; `.btn.sm` is 42px tall; the search field `.search-in` has a minimum height of 40px; `.icon` buttons (checklist and comment actions, emoji picker close) have minimums of 32 by 40px; the matrix person chip `.who` has a minimum height of 32px; and the task checkbox `.ck` is 22 by 22px, with an extended hit area of 38 by 38px calculated from its 2px border and the pseudo-element at `inset: -10px`. Set each hit area to at least 44px in both dimensions. This overlaps the planned UI audit items H1 and M3 above; do them together. See `DESIGN.md`. Mike: "curb watch should remain light only. Add all other feedback as roadmap fixes" (Dec 30, 2026, relayed by Product Lead).

- **Replace the Important star emoji with an SVG** (Planned). `src/app/task-row.tsx` renders the star character U+2B50 as the Important marker, which goes against the no-emoji rule for new Family To-Do UI. Replace it with an inline SVG and keep the accessible label 'Important'. This is the same change as the planned UI audit item M5 above. See `DESIGN.md`. Mike: "curb watch should remain light only. Add all other feedback as roadmap fixes" (Dec 30, 2026, relayed by Product Lead).

- **Apply reduced motion to all transitions** (Planned). Reduced-motion rules in `src/app/globals.css` cover only `.toast`, `.title-field` and `.add-pill`. They do not disable the background transition on `.switch`, the transform transition on its thumb `.switch::after`, or the transform transition on the Done section chevron `.list-done-toggle::after`. Disable these under `prefers-reduced-motion: reduce`, preferably with a global rule. See `DESIGN.md`. Mike: "curb watch should remain light only. Add all other feedback as roadmap fixes" (Dec 30, 2026, relayed by Product Lead).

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
