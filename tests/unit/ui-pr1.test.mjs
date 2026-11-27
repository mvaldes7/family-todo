// UI audit PR 1 (forms and keyboard): H4, H5 wiring, H2, M1, M2, L1, L9.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (p) => readFileSync(new URL(`../../src/${p}`, import.meta.url), "utf8");
const css = read("app/globals.css");
const detail = read("app/tasks/[id]/task-detail.tsx");

test("H4: Enter in the list rename saves; Delete is never the form's default (implicit) submit button", () => {
  const f = read("app/list-forms.tsx");
  const form = f.slice(f.indexOf('<form action={action} className="t edit-form"'), f.indexOf("</form>", f.indexOf("edit-form")));
  // Implicit submission (Enter in a text field) uses the first submit button in tree order. Every <button> that
  // isn't explicitly type="button" is a submit button; the first one must be Save.
  const buttons = [...form.matchAll(/<button\b([\s\S]*?)>/g)].map((m) => m[1]);
  const submits = buttons.filter((b) => !/type="button"/.test(b));
  assert.ok(submits.length >= 1);
  assert.match(submits[0], /value="save"/);
  assert.ok(!submits.some((b) => /delete/i.test(b)), "Delete is not a submit button");
  const del = buttons.find((b) => /danger/.test(b));
  assert.match(del, /type="button"/);
  assert.match(form, /if \(!confirm\(`Delete "\$\{name\}" and its tasks\?`\)\) return;/);
  assert.match(form, /fd\.set\("intent", "delete"\);\s*startTransition\(\(\) => action\(fd\)\);/);
  assert.match(read("app/lists/actions.ts"), /form\.get\("intent"\) === "delete"/);
});

test("H5: every task-detail field autosaves through saveTaskAction; Complete finishes first; Delete abandons", () => {
  assert.match(detail, /return saveTaskAction\(\{\}, fd\);/);
  assert.match(detail, /onChange=\{\(e\) => schedule\(delayFor\(/, "every input/select/switch change schedules a save");
  assert.match(detail, /\}, \[assignee, override, repeat, dueDate, dueTime\]\);/, "state-driven fields and clear buttons");
  assert.match(detail, /document\.addEventListener\("visibilitychange", onHide\)/);
  assert.match(detail, /window\.addEventListener\("pagehide", onPageHide\)/);
  assert.match(detail, /window\.addEventListener\("beforeunload", onBeforeUnload\)/);
  assert.match(detail, /document\.addEventListener\("click", onClick, true\)/, "back pill / tab bar held until saved");
  assert.match(detail, /void a\.flush\(\)\.then\(\(ok\) => \{ if \(ok\) router\.push\(href\);/);
  assert.match(detail, /return \(\) => \{[\s\S]*void a\.flush\(\);\s*\};/, "unmount (swipe back) flushes");
  // REV-058 #2: Complete/Delete lock the form, then finish (save exactly what's on screen, then stop) or abandon.
  assert.match(detail, /<form id="task-form" ref=\{formRef\} inert=\{busy \|\| undefined\}/);
  // Flow logic lives in src/lib/task-end.ts (tested in task-end.test.mjs).
  const end = read("lib/task-end.ts");
  assert.match(end, /if \(!\(await auto\.finish\(\)\)\) \{ setEnding\(null\); return; \}/);
  assert.match(end, /\} finally \{\s*auto\.resume\(\);\s*setEnding\(null\);/);
  assert.match(end, /await auto\.abandon\(\);/);
  assert.match(detail, /runComplete\(/);
  assert.match(detail, /runDelete\(/);
  assert.doesNotMatch(detail, /action=\{(doneAction|delAction)\}/);
  assert.match(detail, /Changes save automatically\./);
});

test("REV-058 #1: the swipe-back flush reads the remembered snapshot (form ref is null after unmount)", () => {
  assert.match(detail, /const read = createSnapshotReader\(\(\) => formRef\.current,/);
  assert.match(detail, /const schedule = \(ms: number\) => \{ readRef\.current\(\); auto\.current\?\.schedule\(ms\); \};/);
  assert.match(detail, /readRef\.current\(\); auto\.current\?\.schedule\(250\);/);
});

test("REV-058 #3: only errors and Retry are live; Saving…/Saved are visual only", () => {
  const hd = detail.slice(detail.indexOf('<header className="task-hd">'), detail.indexOf("</header>"));
  assert.doesNotMatch(hd, /role="status"/);
  assert.equal((hd.match(/aria-live/g) ?? []).length, 1);
  assert.match(hd, /<span className="as-live" aria-live="polite">\s*\{retryable \? <button/);
  assert.match(hd, /\{retryable \? null : <span className="as-status">\{label\}<\/span>\}/);
  assert.match(detail, /<div className="detail-msg" aria-live="polite">\s*\{error \?/);
});

test("REV-058 #4: auth and family failures come back as a non-retryable result, not a thrown error", () => {
  const act = read("app/tasks/actions.ts");
  assert.match(act, /if \(e instanceof NotSignedInError\) return \{ error: SIGNED_OUT_TEXT, code: "auth" \};/);
  assert.match(act, /if \(e instanceof NoFamilyError\) return \{ error: NO_FAMILY_TEXT, code: "auth" \};/);
  for (const fn of ["saveTaskAction", "completeTaskAction", "deleteTaskAction"]) {
    const body = act.slice(act.indexOf(`export async function ${fn}`));
    const block = body.slice(0, body.indexOf("\n}\n"));
    assert.match(block, /const auth = authResult\(e\);\s*if \(auth\) return auth;/, fn);
  }
  assert.doesNotMatch(act, /^export const/m, '"use server" files may only export async functions');
});

test("H2: due date/time and notes inputs are 16px (no iOS focus zoom)", () => {
  assert.match(css, /\.due-in input \{ font: inherit; font-size: 16px;/);
  assert.match(css, /\.notes \{ width: 100%; font: inherit; font-size: 16px;/);
  assert.doesNotMatch(css, /\.(due-in input|notes) \{[^}]*font-size: 15/);
  // No rule that targets a text control sets it under 16px.
  const small = [...css.matchAll(/([^{}]*\b(?:input|textarea|select)\b[^{}]*)\{([^}]*)\}/g)]
    .filter(([, , body]) => /font-size: *(?:[0-9]|1[0-5])(?:\.\d+)?px/.test(body)).map(([, sel]) => sel.trim());
  assert.deepEqual(small, []);
});

test("M1: scroll-padding-top keeps focused fields clear of the status bar and sticky task header", () => {
  assert.match(css, /html \{ scroll-padding-top: calc\(env\(safe-area-inset-top, 0px\) \+ 8px\); \}/);
  assert.match(css, /html:has\(\.task-page\) \{ scroll-padding-top: calc\(env\(safe-area-inset-top, 0px\) \+ 72px\); \}/);
});

test("M2: add sheet tracks the iOS keyboard via visualViewport (--kb)", () => {
  const add = read("app/add-task.tsx");
  assert.match(add, /window\.visualViewport/);
  assert.match(add, /d\.style\.setProperty\("--kb", `\$\{d\.open \? keyboardLift\(window\.innerHeight, vv\.height, vv\.offsetTop\) : 0\}px`\)/);
  assert.match(add, /removeEventListener\("resize", sync\)/);
  assert.match(css, /max-height: calc\(100dvh - env\(safe-area-inset-top\) - 12px - var\(--kb, 0px\)\);/);
  assert.match(css, /\.sheet-body \{ scroll-padding-bottom: calc\(24px \+ env\(safe-area-inset-bottom\) \+ var\(--kb, 0px\)\); \}/);
  assert.match(css, /\.sheet\[open\] \{ margin-bottom: var\(--kb, 0px\); \}/);
  assert.doesNotMatch(css, /dvh tracks the on-screen keyboard/, "stale claim corrected");
});

test("L1: back-pill comment matches the header layout", () => {
  assert.doesNotMatch(css, /\.shell already pads safe-area-inset-top, so only spacing here/);
});

test("L9: comment posts with Cmd/Ctrl+Enter and shows pending labels", () => {
  const ex = read("app/tasks/[id]/task-extras.tsx");
  assert.match(ex, /e\.key === "Enter" && \(e\.metaKey \|\| e\.ctrlKey\)[^\n]*requestSubmit\(\)/);
  assert.match(ex, /useFormStatus\(\)/);
  assert.match(ex, /\{pending \? "Posting…" : "Post"\}/);
  assert.match(read("app/list-forms.tsx"), /\{pending \? "Adding…" : "Add"\}/);
});

test("house rules: no emoji in the new status UI; status colors meet 4.5:1 on --bg", () => {
  const hd = detail.slice(detail.indexOf('<header className="task-hd">'), detail.indexOf("</header>"));
  assert.doesNotMatch(hd, /\p{Extended_Pictographic}/u);
  assert.match(css, /\.as-status \{ font-size: 14px; color: #6f6c84;/);
});
