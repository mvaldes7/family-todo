// Accent = the signed-in person's account color, with readable foregrounds and no leftover purple.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { accentFg, accentInk, accentVars, contrast, luminance, FALLBACK_ACCENT } from "../../src/lib/accent.ts";
const read = (p) => readFileSync(new URL(`../../src/${p}`, import.meta.url), "utf8");
const css = read("app/globals.css");

test("luminance and contrast follow WCAG", () => {
  assert.equal(luminance("#000000"), 0);
  assert.ok(Math.abs(luminance("#ffffff") - 1) < 1e-9);
  assert.ok(Math.abs(contrast("#000", "#fff") - 21) < 1e-9);
  assert.equal(luminance("nope"), 0);
});

test("filled-button foreground: white on dark/saturated, dark ink on light colors", () => {
  assert.equal(accentFg("#3b7bf6"), "#fff");
  assert.equal(accentFg("#1d1b2e"), "#fff");
  assert.equal(accentFg("#f5a524"), "#1d1b2e");
  assert.equal(accentFg("#ffe680"), "#1d1b2e");
  for (const c of ["#3b7bf6", "#ec4f9a", "#22a565", "#f5a524", "#e5484d", "#7b61ff", "#ffe680"]) assert.ok(contrast(c, accentFg(c)) >= 3, c);
});

test("link ink on white reaches 4.5:1; dark accents are unchanged", () => {
  assert.equal(accentInk("#1d1b2e"), "#1d1b2e");
  for (const c of ["#3b7bf6", "#ec4f9a", "#22a565", "#f5a524", "#ffe680", "#ffffff"]) assert.ok(contrast(accentInk(c), "#fff") >= 4.5, c);
});

test("accentVars: session color or fallback", () => {
  assert.deepEqual(Object.keys(accentVars("#EC4F9A")), ["--accent", "--accent-fg", "--accent-ink"]);
  assert.equal(accentVars("#EC4F9A")["--accent"], "#ec4f9a");
  assert.equal(accentVars(null)["--accent"], FALLBACK_ACCENT);
  assert.equal(accentVars("red;x:y")["--accent"], FALLBACK_ACCENT);
  assert.match(read("app/layout.tsx"), /<html lang="en" style=\{accentVars\(me\?\.color\) as React\.CSSProperties\}>/);
});

test("no purple/indigo hex, rgb or named colors left in the CSS", () => {
  assert.doesNotMatch(css, /#5b4cf0|#7b61ff|#ece9fe|#e2d6f0|rgba?\(\s*91\s*,\s*76\s*,\s*240/i);
  assert.doesNotMatch(css, /\b(purple|indigo|violet|rebeccapurple|blueviolet|mediumpurple|slateblue)\b/i);
  // any saturated hex with hue in the purple/indigo band (240-300deg) fails
  for (const h of css.match(/#[0-9a-f]{6}\b/gi) ?? []) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, s = mx ? d / mx : 0;
    if (s < 0.25 || !d || mx < 0.3) continue; // near-black ink and greys are neutral
    let hue = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    hue = (hue * 60 + 360) % 360;
    assert.ok(hue < 240 || hue > 300, `${h} is purple/indigo`);
  }
});

test("accent surfaces use the account variables; glows derive from the accent", () => {
  assert.match(css, /\.fab \{[^}]*background: var\(--accent\); color: var\(--accent-fg\);[^}]*box-shadow: 0 8px 20px color-mix\(in srgb, var\(--accent\) 40%, transparent\)/);
  assert.match(css, /\.btn\.primary \{ background: var\(--accent\); color: var\(--accent-fg\); box-shadow: 0 8px 20px color-mix\(in srgb, var\(--accent\) 30%, transparent\)/);
  assert.match(css, /\.tabbar a\.on \{ color: var\(--accent-ink\); \}/);
  assert.match(css, /\.back a \{ color: var\(--accent-ink\);/);
  assert.match(css, /\.link \{[^}]*color: var\(--accent-ink\);/);
  assert.match(css, /\.own \{ --c: var\(--accent\); \}/);
});
