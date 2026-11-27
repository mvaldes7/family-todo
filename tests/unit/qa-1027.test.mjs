// TSK-029: QA 10/27 fixes (long titles, 360px layout, blank-field messages, Save stays, emoji close).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { blankError, nearLimit } from "../../src/lib/form-checks.ts";
const read = (p) => readFileSync(new URL(`../../src/${p}`, import.meta.url), "utf8");
const css = read("app/globals.css");
const addTask = read("app/add-task.tsx"), detail = read("app/tasks/[id]/task-detail.tsx");
const manage = read("app/family/manage.tsx"), onboarding = read("app/onboarding/form.tsx");
const actions = read("app/tasks/actions.ts"), picker = read("app/emoji-picker.tsx"), tasks = read("lib/data/tasks.ts");

test("#1 reopen retracts only an untouched spawned occurrence", () => {
  assert.match(tasks, /if \(u\[0\]\.next_task_id\) await retractSpawned\(s, id, String\(u\[0\]\.next_task_id\)\);/);
  const fn = tasks.slice(tasks.indexOf("async function retractSpawned"));
  for (const guard of ["n.completed_at is null", "n.next_task_id is null", "n.updated_at = n.created_at", "task_comments", "activity_events", "c.done"]) assert.ok(fn.includes(guard), guard);
});

test("#2 long unbroken titles wrap; title fields capped at 200 with a counter near the limit", () => {
  assert.match(css, /\.tx \{[^}]*overflow-wrap: anywhere/);
  assert.match(css, /\.detail-title textarea \{ overflow-wrap: anywhere; \}/);
  for (const f of [addTask, detail]) {
    assert.match(f, /maxLength=\{200\}/);
    assert.match(f, /nearLimit\(len, 200\)/);
  }
  assert.equal(nearLimit(179, 200), null);
  assert.equal(nearLimit(180, 200), "180/200");
  assert.equal(nearLimit(200, 200), "200/200");
});

test("#4 360px: detail title clears the header avatar; Due row stays on one line", () => {
  assert.match(css, /\.detail-title \{[^}]*padding: 8px 64px 16px 20px/);
  assert.match(css, /\.row:has\(\.due-in\) \{ flex-wrap: nowrap; \}/);
  assert.match(css, /\.due-in input\[type=date\], \.due-in input\[type=time\] \{ flex: 1 1 auto; min-width: 0; \}/);
});

test("#5 Matrix grid leaves room for the floating + button", () => {
  assert.match(css, /\.mx \{[^}]*margin: 4px 12px calc\(60px \+ 28px\)/);
});

test("#6 blank title / family name show a message instead of silently doing nothing", () => {
  assert.equal(blankError("", "Title"), "Title can't be empty.");
  assert.equal(blankError("   ", "Family name"), "Family name can't be empty.");
  assert.equal(blankError(null, "Title"), "Title can't be empty.");
  assert.equal(blankError(" x ", "Title"), null);
  for (const [f, label] of [[addTask, "Title"], [detail, "Title"], [manage, "Family name"], [onboarding, "Family name"]]) {
    assert.match(f, /noValidate/);
    assert.ok(f.includes(`blankError(`) && f.includes(`"${label}"`), label);
    // Task detail autosaves, so its messages are calm: one polite live region instead of role="alert".
    assert.match(f, f === detail ? /className="detail-msg" aria-live="polite"/ : /role="alert"/);
  }
});

test("#7 Save on task detail stays on the page like Complete", () => {
  const save = actions.slice(actions.indexOf("export async function saveTaskAction"), actions.indexOf("export async function completeTaskAction"));
  assert.doesNotMatch(save, /redirect\(/);
  assert.match(save, /return \{ ok: \(prev\.ok \?\? 0\) \+ 1 \};/);
  // PR 1 (H5): autosave replaced the Save button; status shows in the header's polite live region.
  assert.match(detail, /status\.kind === "saved" \? "Saved"/);
  assert.match(detail, /className=\{retryable \? "as-status sr-only" : "as-status"\} role="status" aria-live="polite"/);
});

test("#8 emoji picker: no redundant Done; a close control and backdrop/Esc still close without picking", () => {
  assert.doesNotMatch(picker, />Done</);
  assert.match(picker, /aria-label="Close without choosing" onClick=\{close\}/);
  assert.match(picker, /onClick=\{\(e\) => e\.target === dlg\.current && close\(\)\}/);
});

test("detail: autosave never submits the form as an action, so React never resets the controlled selects", () => {
  const d = readFileSync(new URL("../../src/app/tasks/[id]/task-detail.tsx", import.meta.url), "utf8");
  assert.match(d, /<form id="task-form" ref=\{formRef\}/);
  const tag = d.slice(d.indexOf('<form id="task-form"'), d.indexOf(">", d.indexOf("onSubmit=", d.indexOf('<form id="task-form"'))));
  assert.doesNotMatch(tag, /action=/);
  assert.doesNotMatch(d, /syncSelects|setSynced/);
  assert.doesNotMatch(d, /<AlertPicker key=/); // a remount would drop unsaved alert picks
  assert.match(d, /<select name="repeat" value=\{repeat\}/);
});
