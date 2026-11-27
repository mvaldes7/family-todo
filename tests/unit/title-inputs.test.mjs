// Task title fields (add sheet + task detail): a soft rounded field tinted in the task owner's color, slightly
// larger/bolder text, and a clear focus ring with WCAG-safe contrast. Replaces the earlier plain-underline look.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { contrast, ownerVars } from "../../src/lib/accent.ts";
const read = (p) => readFileSync(new URL(`../../src/${p}`, import.meta.url), "utf8");
const css = read("app/globals.css");
const add = read("app/add-task.tsx");
const detail = read("app/tasks/[id]/task-detail.tsx");
const rule = (sel) => { const i = css.indexOf(sel + " {"); assert.ok(i >= 0, `missing ${sel}`); return css.slice(i, css.indexOf("}", i) + 1); };
const mix = (hex, t) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * t + 255 * (1 - t)).toString(16).padStart(2, "0")).join("");
const COLORS = ["#3b7bf6", "#ec4f9a", "#22a565", "#f5a524", "#7b61ff", "#e5484d"];

test("both title fields use .title-field and carry the owner color vars", () => {
  assert.match(add, /name="title" [^>]*className="title-field"/);
  assert.match(detail, /className=\{task\.done \? "title-field strike" : "title-field"\}/);
  assert.match(add, /style=\{ownerVars\(whoColor\) as React\.CSSProperties \| undefined\}/);
  assert.match(detail, /style=\{ownerVars\(shown\) as React\.CSSProperties \| undefined\}/);
  assert.doesNotMatch(add, /className="title-in"/, "the add title no longer uses the underline style");
});

test("rounded tinted field, 21px bold (16px+ so iOS never zooms), no layout-prop transitions", () => {
  const r = rule(".sheet .stack input.title-field, .detail-title textarea.title-field");
  assert.match(r, /font-size: 21px; font-weight: 700;/);
  assert.match(r, /border: 1px solid color-mix\(in srgb, var\(--tc\) 40%, #fff\); border-radius: 14px;/);
  assert.match(r, /background: color-mix\(in srgb, var\(--tc\) 6%, #fff\);/);
  assert.match(r, /min-height: 52px;/);
  assert.match(r, /transition: border-color \.15s ease, box-shadow \.15s ease, background-color \.15s ease;/);
  assert.doesNotMatch(css, /transition: all/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{ \.title-field, \.add-pill \{ transition: none; \} \}/);
  assert.match(css, /\.own-b \.title-field \{ --tc: var\(--accent\); --tc-ink: var\(--accent-ink\); \}/, "Together falls back to the accent");
});

test("focus and focus-visible draw a 2px ring in the owner ink color", () => {
  assert.match(css, /\.detail-title textarea\.title-field:focus-visible \{\s*outline: none; border-color: var\(--tc-ink\); background: #fff;\s*box-shadow: 0 0 0 1px var\(--tc-ink\), 0 0 0 4px/);
});

test("contrast: focus ring >= 3:1 on white and tint for every account color; text and placeholder >= 4.5:1", () => {
  for (const c of COLORS) {
    const v = ownerVars(c);
    assert.equal(v["--c"], c);
    assert.ok(contrast(v["--c-ink"], "#ffffff") >= 4.5, `${c} ink on white`);
    assert.ok(contrast(v["--c-ink"], mix(c, 0.06)) >= 3, `${c} ink on its tint`);
    assert.ok(contrast("#1d1b2e", mix(c, 0.06)) >= 4.5, `${c} title text`);
    assert.ok(contrast("#6f6c84", mix(c, 0.06)) >= 4.5, `${c} placeholder`);
  }
  assert.match(css, /\.title-field::placeholder \{ color: #6f6c84;/);
  assert.equal(ownerVars(null), undefined, "Together: no inline vars, CSS uses the accent");
  assert.equal(ownerVars("nope"), undefined);
  assert.ok(contrast("#5d5a70", "#ecebf3") >= 4.5, "empty-title Add label stays readable");
});

test("detail title still wraps; checklist Add item keeps the plain hairline style", () => {
  assert.match(css, /\.detail-title textarea \{ overflow-wrap: anywhere; \}/);
  assert.match(css, /\.title-in, \.ci \.title-in \{[^}]*caret-color: var\(--c, var\(--accent\)\);/);
});
