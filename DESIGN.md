# Family To-Do design

Family To-Do is a phone-first shared to-do app and installable PWA. This document describes the visual system as implemented on main at `0d50674`. Nearly all styles are plain CSS in `src/app/globals.css`, loaded by `src/app/layout.tsx`; selectors below are from that stylesheet unless noted. The rules in [Design rules](#design-rules) describe what UI should do. Where the current code differs, this document says so.

## Design rules

Moved from section 6 of `instructions.md`:

- Phone first: touch targets at least 44px, layouts that work down to 360px wide, safe-area aware when installed.
- No emoji in UI chrome. List emoji chosen by users are content and stay.
- Sheets must fit short windows; long titles must wrap or clip cleanly.
- Use the existing CSS variables in `src/app/globals.css` (including `--accent`) instead of new colors.

Additional standing rules from Mike across his projects:

- No emojis in new Family To-Do UI, and no new motion libraries or paid fonts.
- Mobile hit areas are at least 44px.

The color rule in section 5 of `instructions.md` also applies: card accent bars follow the task owner's color, and the app accent follows the signed-in person's color.

## Themes and colors

There is only a light theme. The code has no dark theme, no `prefers-color-scheme` rules, no color-scheme declaration and no theme switcher.

Root variables in `src/app/globals.css`:

| Variable | Initial value | Use |
|---|---|---|
| `--accent` | `#3b7bf6` | Primary buttons, floating add button, focus outlines |
| `--accent-fg` | `#fff` | Text and glyphs on `--accent` |
| `--accent-ink` | `#2f6ad9` | Links, outline button text, active tab |
| `--bg` | `#f7f7fb` | Page background and matrix tiles |
| `--ink` | `#1d1b2e` | Main text, selected chips, normal toast background |
| `--muted` | `#8d8aa0` | Secondary text, metadata, labels, empty states |
| `--line` | `#ebeaf2` | Tab bar and some row dividers |
| `--done` | `#34c27a` | Completed checkboxes, checked switches, Mark complete button |
| `--mike` | `#3b7bf6` | Half of the split color used for Together tasks |
| `--emma` | `#ec4f9a` | Other half of the Together split color |

Other root variables are dimensions: `--nav-h: 56px`, `--toast-h: 40px`, `--toast-gap: 12px` and `--toast-nav: 0px`. `--toast-nav` becomes `--nav-h` when the tab bar is rendered.

### Personal and task colors

- `src/app/layout.tsx` always sets `--accent`, `--accent-fg` and `--accent-ink` inline on `<html>` through `accentVars()` in `src/lib/accent.ts`. The `--accent` is the signed-in person's color, or `#3b7bf6` when there is no valid color.
- `--accent-fg` is `#fff` when white on the accent reaches 3:1 contrast; otherwise it is `#1d1b2e`.
- `--accent-ink` is the accent itself if it reaches 4.5:1 on white; otherwise it is mixed toward `#1d1b2e` in 5% steps until it does. For the default blue this gives `#3871e2`, so the initial CSS value `#2f6ad9` is overridden by the root layout.
- Selectable colors in `src/lib/validate.ts`, named in `src/lib/task-color.ts`: Blue `#3b7bf6`, Pink `#ec4f9a`, Green `#22a565`, Orange `#f5a524`, Purple `#7b61ff` and Red `#e5484d`. The color picker also keeps a person's existing color if it isn't one of these. Defaults are blue for Mike and pink for Emma.
- A task's color is its own override, otherwise the assignee's member color (`src/lib/task-color.ts`).
- Local variables: `.own` sets `--c` to `--accent`; task components override it with the task color. `.own-b` sets `--c` to a vertical split gradient of `--mike` and `--emma`. `ownerVars()` sets `--c-ink`, the readable shade used for task title focus. The title field maps these to `--tc` and `--tc-ink`, and Today sets `--me` to the current person's color (`src/app/page.tsx`).

### Other colors written directly in CSS

There is no white, error, or control-border color variable.

| Value | Use in `src/app/globals.css` |
|---|---|
| `#fff` | Cards, groups, sheets, fields; selected segments |
| `#f0eff5` | Dividers between task rows and detail rows; current item in the matrix person menu |
| `#e2e0ec` | Field and chip borders; unchecked switch track |
| `#ecebf3` | Segmented control tracks, secondary and undo buttons, neutral Add button |
| `#f4f3f9` | Emoji picker options |
| `#77748a`, `#6f6c84` | Subtitles, dates, detail labels; placeholders, autosave status, hints |
| `#5f5c72`, `#5d5a70` | Unselected segmented controls and chips; neutral Add button text |
| `#9a97ab` | Inactive tab labels and group counts |
| `#a9a6b8` | Struck-through completed task text |
| `#c9c6d8`, `#d7d5e2`, `#e4e2ec`, `#b8b6c6` | Default checkbox border, default matrix tile border, progress tracks, matrix "later" quadrant |
| `#e5484d` | Errors, overdue text, danger actions, urgent-and-important matrix quadrant |
| `#fdecec` | Danger button background |
| `#fff1f1` with `#b4232a` | Error toast background and text |
| `#1f8a53` | `.ok` success text |
| `#f5a524` | Orange matrix quadrant marker |

Tints are made with `color-mix(in srgb, ...)`: the back pill uses `--accent` at 10% on transparent (18% when pressed) with a 22% border; a selected emoji option uses `--accent` at 12% on white; the task title field uses the owner color at 6% on white with a 40% border.

The browser and manifest theme color is the fixed `#3b7bf6` (`src/app/layout.tsx`, `src/app/manifest.ts`); the manifest background is `#f7f7fb`. The app icon is a white check on `#5b4cf0` (`public/icon.svg`) and doesn't change with the person's color.

## Typography

- The only font stack is on `body`: `-apple-system, "Inter", "Segoe UI", Roboto, Helvetica, Arial, sans-serif`, with antialiased smoothing. Inter is used only if it is installed; the repo loads no web fonts. Most form controls and buttons use `font: inherit` before setting their own size and weight.
- There is no named type scale, and `body` doesn't set a base font size or line height. Explicit sizes include half pixels: 10, 10.5, 11, 11.5, 12, 12.5, 13, 13.5, 14, 14.5, 15, 15.5, 16, 17, 18, 20, 21, 22, 24, 25, 26, 30, 34 and 36px.

| Text | Size and weight |
|---|---|
| Today heading (`.hx h1`) | 36px, 800, letter-spacing `-1px`, line-height 1.05 |
| Page heading (`.hdr h1`) | 30px, 800, letter-spacing `-0.5px` |
| Task title field (`.title-field`) | 21px, 700, line-height 1.3 |
| Buttons (`.btn`) | 17px, 700; small 15px, big 18px |
| Form fields | Usually 16px (`.title-in` is the exception at 20px) |
| Task rows (`.t`) | 15.5px |
| Subtitles, dates, toasts, autosave status | 14px |
| Section labels (`.sec`) | 13px, 700, uppercase, letter-spacing `0.6px` |
| Form labels and legends | 13px, 700, uppercase, letter-spacing `0.4px` |
| Task metadata (`.t .meta`) | 12.5px |
| Matrix hints and metadata, bottom tab labels | 11px |

- Weights used are 400, 500, 600, 700 and 800. Most emphasized text is 600 or 700.
- Line heights are set only on some elements (1, 1.05, 1.2, 1.25, 1.3 and 1.35).
- Task titles in rows wrap anywhere (`.tx`, `.ev-body p`, comments too). List names, person names and the back label use a single line with an ellipsis. Matrix tile titles are clamped to two lines.

## Layout, spacing and radius

- The app is a centered column: `.shell` is `max-width: 480px`, `min-height: 100dvh`. Bottom sheets are also capped at 480px. The bottom tab bar itself spans the full width.
- There are no responsive width breakpoints. The only media queries are for reduced motion. Layouts are meant to work down to 360px wide.
- Every element uses `box-sizing: border-box` and a reset of margin and padding to 0.
- There is no spacing scale or spacing token. Common gaps are 4, 6, 8, 10, 12 and 14px. Headers and several controls have 20px side padding; groups and cards (`.grp`, `.card`) sit 16px from the sides; the matrix sits 12px from the sides; section labels have 22px side padding. Task rows use 11px vertical padding and detail rows 10px.
- There are no radius tokens. Common values: inputs 12px (due date and time fields 10px), task title fields 14px, buttons 16px (small 12px, big 18px), groups and cards 18px, segmented controls 14px with 11px inner options, matrix quadrants 14px with 9px tiles, chips 20px, back pill 22px, Add and Retry pills 999px, bottom sheets 22px on the top corners, avatars and checkboxes 50%.
- There are no shadow tokens. Groups and matrix quadrants use `0 1px 3px rgba(0,0,0,.05)`; detail cards have no shadow. Selected segments use `0 1px 3px rgba(0,0,0,.08)`. Primary buttons and the floating add button have an accent-colored glow, `0 8px 20px`. The person menu uses `0 8px 24px rgba(0,0,0,.14)` and toasts `0 6px 18px rgba(29,27,46,.18)`.

### Safe areas and stacking

- The viewport uses `viewportFit: cover`. The shell pads for the top and bottom safe areas. A fixed `.safe-top` bar covers the top inset with the page background.
- The task detail header is sticky and takes the top inset itself; on that page the shell drops its top padding and hides the header avatar.
- `html` scroll padding keeps focused elements clear of the bottom navigation and the status bar or task header. Left and right safe-area insets are used by the toast wrapper, but not by the shell or tab bar.
- Stacking order: sheet header 1; avatar progress ring 3; header avatar 4; floating add button 5; matrix person menu 6; tab bar 10; top safe-area bar 15; task header 16; toast 30.

## Components and patterns

| Component | Current pattern |
|---|---|
| Page headers | `.hdr` with an `h1` and `.sub`. Today uses `.hdr.hx`, with a 4px left border in the person's color, an uppercase date, counts and a thin segmented progress bar. The 44px header avatar (`src/app/me-link.tsx`) opens Family; on Today an SVG progress ring surrounds it. |
| Bottom navigation | `.tabbar` (`src/app/tab-bar.tsx`): fixed, `rgba(255,255,255,.96)` with a 10px backdrop blur. Five tabs defined in `src/lib/theme.ts`: Today, My Tasks, Matrix, Activity, Lists. Each has a text glyph and a label; the active tab uses `--accent-ink` and `aria-current="page"`. Hidden when signed out and on sign-in, onboarding and invite pages. |
| Groups and cards | `.grp` for grouped lists and `.card` with `.row` (minimum height 52px) for task details, with the label on the left and the value on the right. |
| Task rows | `.t.own` (`src/app/task-row.tsx`): circular completion button, linked title and metadata, and a 3px left bar in the owner color. Completed titles are struck through and the bar fades to 0.3 opacity. Overdue metadata is red. |
| Avatars | `.av`: 28px circle with white initial (24px small, 22px in switchers, 34px in the header). Together tasks use a diagonal split of `--mike` and `--emma`. |
| Buttons | `.btn`: 54px tall, 16px radius, no border. Variants: `.primary` (accent), `.secondary` and `.undo` (neutral), `.outline`, `.danger`, `.danger-link`, `.complete` (green), `.sm` (42px) and `.big` (60px). `.btn:disabled` is 0.6 opacity. `.link` is a text button. |
| Add task | The 60px circular `.fab` is fixed at the bottom right, 96px above the bottom safe area. Pages with it add bottom padding so it doesn't cover the last item. The add sheet header's `.add-pill` is the primary action; it stays neutral and focusable while the title is empty. Checklist Add buttons use the quieter outline style. |
| Sheets | Native `<dialog class="sheet">` bottom sheets over `rgba(29,27,46,.35)`. Height is capped to the viewport; the header stays pinned and `.sheet-body` scrolls. The add sheet sets `--kb` from `visualViewport` to stay above the on-screen keyboard (`src/app/add-task.tsx`, `src/app/emoji-picker.tsx`). |
| Forms | `.stack` is a vertical form with 14px gaps. Inputs are white with a 1px `#e2e0ec` border. Date and time pairs use `.row2`, a two-column grid. The task title field is tinted with the owner color and turns white on focus. Notes and checklist entry fields are plain, with an underline on focus. Switches (`.switch`) are 51 by 31px and turn green when checked. |
| Segmented controls and chips | `.seg` and `.seg-opts` have a gray track; the selected option is white. `.chip` filters are white pills, and the selected chip is dark. |
| Task detail header | `.task-hd`: back, title and save status on a three-column sticky grid. The back pill is an accent-tinted link of at least 44px. Autosave status is quiet text, with a Retry pill on errors. |
| Priority matrix | `.mx`: two-by-two grid; each quadrant scrolls internally (maximum height 270px). Tiles have the same 3px owner bar. A `details`-based person chip opens a floating menu (`src/app/matrix/person-chip.tsx`). |
| Lists and emoji | List emoji chosen by users appear in list rows. The list emoji picker is a sheet with a grid of options at least 48px wide. Completed list tasks are in a collapsible Done section with a CSS chevron. |
| Feedback | `.err` inline errors, `.empty` empty states, `Notice` (`src/app/notice.tsx`, `role="status"`), and the save toast (`src/app/save-toast.tsx`): a fixed bottom-center dark pill above the tab bar, with a separate error style. |

Icons are mostly text glyphs (tab glyphs, `+`, check marks) and the star emoji for important tasks. Plain inline SVGs are used for the avatar progress ring and the due date clear button (`src/app/due-clear.tsx`).

## Motion

All motion is CSS transitions; there are no keyframe animations and no motion library dependencies.

| Element | Transition | Disabled when reduced motion is preferred? |
|---|---|---|
| `.toast` | Opacity, 0.25s ease | Yes |
| `.title-field` | Border color, shadow, background, 0.15s ease | Yes |
| `.add-pill` | Background, text color, shadow, opacity, 0.15s ease | Yes |
| `.switch` and its thumb | Background and transform, 0.15s | No |
| Done section chevron | Transform, 0.15s | No |

Reduced-motion handling is not global; it applies only to the three elements marked above. Sheets and menus open without an animation. Scrolling fields into view uses `scrollIntoView` without smooth behavior. Some buttons have pressed states: the back pill darkens its tint, and Add and Retry drop to 0.85 opacity. There are no `:hover` rules.

## Accessibility

- **Touch targets.** The house rule is at least 44px, with layouts working down to 360px. Many controls meet it: tab bar links are at least 48px tall; the header avatar, clear date/time buttons, Add and Retry pills, matrix tiles and Done toggles are at least 44px; `.tap` sets a 44px minimum. The implementation is inconsistent: color swatches are 36 by 36px, `.btn.sm` is 42px, the search field's minimum height is 40px, checklist `.icon` buttons are at least 32 by 40px, and the matrix person chip's minimum height is 32px. The task checkbox is a 22px circle with an absolute pseudo-element extending 10px beyond its inner edge, which the UI audit in ROADMAP lists among near-miss targets.
- **Inputs at 16px.** Most text inputs, selects and textareas are 16px, and ROADMAP records that 16px avoids iOS zoom on focus. There is no global rule for all form controls. Task titles are 21px. Two checklist Add item fields differ: the task detail field also has `.title-in`, which forces 20px, while the add sheet field is 16px. Some controls, such as the time zone select in `src/app/family/summary-toggle.tsx`, have no matching font-size rule.
- **Tabular numbers.** Only the Today progress fraction (`.st-frac`) and the autosave status (`.as-status`) use `font-variant-numeric: tabular-nums`. There is no global tabular-number rule.
- **Focus.** There is no global focus style. Some controls draw `outline: 2px solid var(--accent)` with a 2px offset on focus-visible (back pill, emoji picker, person chip, Add, Retry, outline buttons, Done toggle). Task titles use a 1px ring plus a 4px tinted halo. Notes, checklist entry and search remove the outline and change a border instead.
- **Semantics.** The root language is `en`. Icon-only controls use `aria-label`; decorative glyphs and avatars are `aria-hidden`; `.sr-only` hides text visually. Toasts use a polite status region and an alert region for errors. Dialogs are labelled.
- **Contrast.** Several current colors are below 4.5:1 on white: `--muted` `#8d8aa0` (3.35:1), inactive tabs `#9a97ab` (2.84:1) and error red `#e5484d` (3.91:1). White on the default accent `#3b7bf6` is 3.93:1. Newer elements such as the title placeholder and autosave status document 4.5:1 contrast in their code comments.
- The Nov 27, 2026 UI audit in [ROADMAP.md](ROADMAP.md) lists the remaining tap target, safe area, contrast and icon work, including open decisions for Mike.

## What to avoid

- Emoji in UI chrome or new UI. List emoji chosen by users are content and remain. The existing star on important task rows (`src/app/task-row.tsx`) is a known exception recorded in the UI audit, not a pattern to copy.
- Introducing new colors instead of using the existing CSS variables.
- New motion libraries or paid fonts.
- Touch targets below 44px and layouts that fail at 360px.
- Input text below 16px; the UI audit recorded that smaller inputs cause iOS to zoom on focus.
- Sheets that overflow short windows, and long titles that overflow instead of wrapping or clipping.
- Designs previously decided against (`ROADMAP.md`): the expanded Today progress bar (a thin ring around the header avatar was chosen instead; a thin segmented bar remains), and "Show more" buttons in the matrix (quadrants scroll instead). The collapsible Done section on list pages does have a "Show more" button for loading older tasks.

## Inconsistencies and undefined parts

- Many colors, and all type sizes, spacing, radii and shadows, are written directly per component rather than as tokens. White cards, input borders and error red are repeated as literals.
- Besides `--muted` (`#8d8aa0`), several secondary gray-purple text colors are used without a token: `#77748a`, `#6f6c84`, `#5f5c72`, `#5d5a70` and `#9a97ab`.
- Later rules override earlier ones for the same selectors, for example segmented form controls, matrix quadrants and tiles, and the old task title field. Read the whole stylesheet before relying on a rule.
- Some older CSS remains: `.title-in` still sets 20px text with `!important`, and the base `.detail-title textarea` rule (25px) is overridden by `.title-field`. The comment above the current matrix layout rules also still mentions "Show N more".
- `src/lib/theme.ts` duplicates some palette colors, but the app imports only `tabs` from it. Its quadrant colors differ from the CSS: it lists `#e5484d`, `#f5a524`, `#3b82f6` and `#22a565` for do now, schedule, delegate and later, while CSS initially set do, plan, delegate and drop to `#e5484d`, `var(--accent)`, `#f5a524` and `#b8b6c6`. The earlier quadrant top borders in CSS are now removed by `.mx-q { border-top: 0; }`.
- Fallbacks for `--line` differ between rules (`#eeeaf5`, `#e3dfee`, `rgba(127,127,127,.2)`), although `--line` is always defined.
- Together colors always use the fixed `--mike` and `--emma` values, even if those people change their colors.
- Capitalization is mixed: most actions are sentence case, but existing names such as "My Tasks" use capitals. The repo doesn't define a general capitalization rule.

## Reference

[Refero Styles](https://styles.refero.design/) is the place to pick a visual reference.

Chosen reference: Not chosen yet (Mike's decision).

Existing references already noted in this repo:

- The original mockups, referred to as `/mockups/family-todo` in `src/lib/theme.ts`; that path isn't in this repository. `src/app/globals.css` also mentions mockup 02 (My Tasks) and mockup 04 (task detail).
- UI Direction A, recorded in [ROADMAP.md](ROADMAP.md): owner-color accent bars ([#30](https://github.com/mvaldes7/family-todo/pull/30), [#31](https://github.com/mvaldes7/family-todo/pull/31)) and the thin progress ring around the header avatar ([#32](https://github.com/mvaldes7/family-todo/pull/32)).

## External references

Refero Styles suggestions from Researcher, relayed by Product Lead, Dec 30, 2026. These are candidates waiting for Mike's pick. Use them only as visual references; don't copy tokens, values or other details from them.

- Things: https://styles.refero.design/style/ec0f5bca-8367-49e7-b8aa-73b3fa09a4a0 (strong fit)
- Apple: https://styles.refero.design/style/aecac5da-f397-4ddf-b71f-de1efc434cb8 (runner-up)
