// Header avatar ring: thin inline SVG concentric with the 44px .me-link box (no conic-gradient/mask for iOS Safari).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ringArc, RING } from "../../src/lib/today-sections.ts";
const read = (p) => readFileSync(new URL(`../../src/${p}`, import.meta.url), "utf8");

test("ringArc: 0 is track only, 100 is a full arc, clamps and rounds", () => {
  assert.equal(ringArc(0), null);
  assert.equal(ringArc(-5), null);
  assert.equal(ringArc(NaN), null);
  assert.deepEqual(ringArc(40), { dasharray: "40 100" });
  assert.deepEqual(ringArc(39.6), { dasharray: "40 100" });
  assert.deepEqual(ringArc(100), { dasharray: "100 0" });
  assert.deepEqual(ringArc(250), { dasharray: "100 0" });
});

test("ring geometry: 3px stroke, 2px gap around the 34px avatar, fits the 44px box", () => {
  assert.equal(RING.size, 44);
  assert.equal(RING.stroke, 3);
  assert.equal(RING.r - RING.stroke / 2 - 17, 2, "2px gap to the avatar edge");
  assert.ok(RING.r + RING.stroke / 2 <= RING.size / 2, "stroke never exceeds the box");
});

test("ring markup + CSS: fixed SVG box, decorative, same box as .me-link, no conic/mask", () => {
  const page = read("app/page.tsx"), css = read("app/globals.css");
  assert.match(page, /<svg className="hx-ring" width=\{RING\.size\} height=\{RING\.size\} viewBox=/);
  assert.match(page, /aria-hidden focusable="false"/);
  assert.match(page, /strokeLinecap="round" pathLength=\{100\}/);
  assert.match(page, /rotate\(-90 /);
  assert.match(page, /fill="none"/);
  const ring = css.match(/\.hx-ring \{[^}]*\}/)[0], me = css.match(/\.me-link \{[^}]*\}/)[0];
  for (const prop of ["top", "right", "width", "height"]) {
    const v = (s) => s.match(new RegExp(`[ ;{]${prop}: ([^;]+);`))[1];
    assert.equal(v(ring), v(me), `ring ${prop} matches .me-link`);
  }
  assert.match(ring, /pointer-events: none/);
  assert.match(ring, /overflow: hidden/);
  assert.doesNotMatch(css, /conic-gradient|mask-image/);
  assert.doesNotMatch(css, /\.hx \{[^}]*position: relative/, "ring is positioned on .shell, not the header");
});
