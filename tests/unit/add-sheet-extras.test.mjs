// New task sheet: Notes + Checklist saved with the task; detail-page checklist works for a just-created task.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { newChecklistTitles } from "../../src/lib/checklist.ts";
const read = (p) => readFileSync(new URL(`../../src/${p}`, import.meta.url), "utf8");

test("newChecklistTitles: trims, collapses spaces, drops blanks, keeps order, caps at 50", () => {
  assert.deepEqual(newChecklistTitles(["  Milk ", "", "   ", "Eggs   and  bread", 7]), ["Milk", "Eggs and bread"]);
  assert.deepEqual(newChecklistTitles([]), []);
  assert.throws(() => newChecklistTitles(["x".repeat(201)]), /at most 200/);
  assert.throws(() => newChecklistTitles(Array.from({ length: 51 }, (_, i) => `i${i}`)), /at most 50/);
  assert.equal(newChecklistTitles(Array.from({ length: 50 }, (_, i) => `i${i}`)).length, 50);
});

test("add sheet: Notes textarea + checklist (Enter or Add click, enterKeyHint=done, keeps focus, no nested form)", () => {
  const s = read("app/add-task.tsx");
  assert.match(s, /<textarea name="notes"[^>]*maxLength=\{2000\}/);
  assert.match(s, /<input type="hidden" name="checklist" value=\{x\.title\} \/>/);
  assert.match(s, /enterKeyHint="done"/);
  assert.match(s, /if \(e\.key === "Enter" && !e\.nativeEvent\.isComposing\) \{ e\.preventDefault\(\); addItem\(\); \}/, "Enter adds an item, never submits the task");
  assert.match(s, /<button type="button" className="btn outline sm" onClick=\{addItem\}>Add<\/button>/);
  assert.match(s, /const addItem = \(\) => \{\s*itemRef\.current\?\.focus\(\);/);
  assert.match(s, /setItems\(\[\]\); setItem\(""\);/, "reset after create clears the draft checklist");
  assert.equal((s.match(/<form/g) ?? []).length, 1, "no nested <form> inside the sheet");
});

test("addTaskAction saves notes and checklist items in the same withFamily transaction, after createTask", () => {
  const a = read("app/tasks/actions.ts");
  const body = a.slice(a.indexOf("export async function addTaskAction"), a.indexOf("export async function toggleTaskAction"));
  assert.match(body, /notes: form\.get\("notes"\)/);
  assert.match(body, /const id = await createTask\([\s\S]*for \(const title of newChecklistTitles\(form\.getAll\("checklist"\)\)\) await addChecklistItem\(s, id, title\);/);
});

test("detail checklist on a just-created task: real server id (no temp id), Enter and Add click both submit", () => {
  const page = read("app/tasks/[id]/page.tsx");
  assert.match(page, /<TaskExtras\s+taskId=\{task\.id\}/, "taskId comes from the loaded DB row");
  const x = read("app/tasks/[id]/task-extras.tsx");
  assert.match(x, /fd\.set\("taskId", taskId\)/);
  assert.match(x, /<form onSubmit=\{onSubmit\} className="ci add">/, "real form: Enter and a mouse click on Add both fire onSubmit");
  assert.match(x, /<button type="submit" className="btn outline sm">Add<\/button>/);
  assert.match(x, /e\.preventDefault\(\);\s*ref\.current\?\.focus\(\);/);
  // Notes on the detail page are part of the task form and saved by saveTaskAction.
  assert.match(read("app/tasks/[id]/task-detail.tsx"), /<textarea name="notes"/);
  assert.match(read("app/tasks/actions.ts"), /notes: form\.get\("notes"\)[\s\S]*updateTask|updateTask[\s\S]*notes: form\.get\("notes"\)/);
});
