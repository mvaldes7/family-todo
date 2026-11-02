// Title fields (add sheet + detail) read as plain text with a 1px inset hairline on focus.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const css = readFileSync(new URL("../../src/app/globals.css", import.meta.url), "utf8");

test("no box, ring, tap highlight; caret in person color", () => {
  assert.match(css, /\.title-in, \.detail-title textarea \{[^}]*-webkit-tap-highlight-color: transparent;[^}]*background: transparent !important; border: 0 !important;[^}]*outline: none; box-shadow: none; caret-color: var\(--c, var\(--accent\)\);/);
  assert.doesNotMatch(css, /\.title-in \{[^}]*border-bottom: 2px/);
  assert.doesNotMatch(css, /\.stack\.own(-b)? \.title-in \{[^}]*border/);
});
test("focus = 1px inset hairline (no layout shift); focus-visible kept", () => {
  assert.match(css, /\.title-in:focus, \.detail-title textarea:focus \{ outline: none; box-shadow: inset 0 -1px 0 var\(--c, var\(--accent\)\); \}/);
  assert.match(css, /\.title-in:focus-visible, \.detail-title textarea:focus-visible \{[^}]*box-shadow: inset 0 -1px 0/);
});
test("detail title still clears the avatar and wraps", () => {
  assert.match(css, /\.detail-title \{[^}]*padding: 8px 64px 16px 20px/);
  assert.match(css, /\.detail-title textarea \{ overflow-wrap: anywhere; \}/);
});
