import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cleanRepeat, CUSTOM_UNITS, REPEAT_OPTIONS } from "../../src/lib/recurrence.ts";
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("every shared repeat option and custom unit is accepted by cleanRepeat", () => {
  assert.equal(REPEAT_OPTIONS[0].value, "none", "default is no repeat");
  for (const o of REPEAT_OPTIONS) if (o.value !== "custom") cleanRepeat(o.value);
  for (const u of CUSTOM_UNITS) assert.deepEqual(cleanRepeat("custom", "2", u.value), { unit: u.value, every: 2 });
  assert.equal(cleanRepeat(null), null, "sheet submitted without a repeat field");
});

test("add-task sheet sends repeat fields in the same create call; defaults to Never", () => {
  const sheet = read("src/app/add-task.tsx"), actions = read("src/app/tasks/actions.ts");
  assert.match(sheet, /useState\("none"\)/);
  assert.match(sheet, /<select name="repeat"/);
  assert.match(sheet, /name="repeatEvery" min=\{1\} max=\{99\}/);
  assert.match(sheet, /<select name="repeatUnit"/);
  assert.match(sheet, /onReset=\{\(\) => \{ setRepeat\("none"\);/, "resets after a successful add");
  assert.match(sheet, /<select name="repeat" value=\{repeat\}/, "controlled so clearing the date can reset Repeat to Never");
  const add = actions.slice(actions.indexOf("export async function addTaskAction"), actions.indexOf("export async function toggleTaskAction"));
  assert.match(add, /repeat: form\.get\("repeat"\), repeatEvery: form\.get\("repeatEvery"\), repeatUnit: form\.get\("repeatUnit"\)/);
  assert.equal((add.match(/createTask\(/g) ?? []).length, 1);
  assert.match(read("src/app/tasks/[id]/task-detail.tsx"), /REPEAT_OPTIONS\.map/, "detail uses the same options");
});
