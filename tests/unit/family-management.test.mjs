import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("complete/uncomplete and Save stay on task detail; Delete still redirects", () => {
  const a = read("src/app/tasks/actions.ts");
  const body = (name) => a.slice(a.indexOf(`export async function ${name}`), a.indexOf("\n}\n", a.indexOf(`export async function ${name}`)));
  assert.doesNotMatch(body("completeTaskAction"), /redirect\(/);
  assert.match(body("completeTaskAction"), /revalidatePath\("\/", "layout"\);\s*return \{\};/);
  assert.match(body("deleteTaskAction"), /redirect\(safeNext/);
  assert.doesNotMatch(body("saveTaskAction"), /redirect\(/); // TSK-029: Save matches Complete
});

test("header avatar links to /family with a 44px target, hidden where the nav is", () => {
  const me = read("src/app/me-link.tsx"), layout = read("src/app/layout.tsx"), css = read("src/app/globals.css");
  assert.match(me, /href="\/family"/);
  assert.match(me, /showTabBar\(true, path\)/);
  assert.match(layout, /<MeLink name=\{me\.displayName\} color=\{me\.color\} \/>/);
  assert.match(css, /\.me-link \{[^}]*width: 44px; height: 44px/);
});

test("remove member needs a confirm step; owner-only UI, never for yourself", () => {
  const m = read("src/app/family/manage.tsx"), page = read("src/app/family/page.tsx");
  assert.match(m, /if \(!confirming\)/);
  assert.match(m, /type="button"[^>]*onClick=\{\(\) => setConfirming\(true\)\}>Remove</);
  assert.match(page, /isOwner && m\.userId !== s\.user\.id && m\.role !== "owner" \? <RemoveMember/);
  assert.match(page, /isOwner \? \(\s*<>\s*<p className="sec">Family<\/p>\s*<section className="grp"><RenameFamilyForm/);
});
