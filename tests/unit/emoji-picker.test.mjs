import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { EMOJI_CHOICES, isSingleEmoji, parseCustomEmoji } from "../../src/lib/emoji.ts";
import { cleanEmoji } from "../../src/lib/validate.ts";
const picker = readFileSync(new URL("../../src/app/emoji-picker.tsx", import.meta.url), "utf8");
const forms = readFileSync(new URL("../../src/app/list-forms.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../../src/app/globals.css", import.meta.url), "utf8");

test("grid: ~40 unique single emojis that pass server validation", () => {
  assert.ok(EMOJI_CHOICES.length >= 36 && EMOJI_CHOICES.length <= 48);
  assert.equal(new Set(EMOJI_CHOICES).size, EMOJI_CHOICES.length);
  for (const e of EMOJI_CHOICES) {
    assert.ok(isSingleEmoji(e), `${e} is one emoji`);
    assert.equal(cleanEmoji(e), e);
  }
});

test("isSingleEmoji rejects text, multiples and empty", () => {
  for (const s of ["", "a", "🏠🏠", "🏠a", "1"]) assert.equal(isSingleEmoji(s), false, s);
  assert.equal(isSingleEmoji("👨‍👩‍👧"), true);
});

test("custom input uses existing validation", () => {
  assert.deepEqual(parseCustomEmoji(" 🦄 "), { value: "🦄" });
  assert.deepEqual(parseCustomEmoji("abc"), { error: "Pick an emoji." });
  assert.deepEqual(parseCustomEmoji("<b>"), { error: "Pick an emoji." });
  assert.ok("error" in parseCustomEmoji("   "));
  assert.ok("error" in parseCustomEmoji("😀".repeat(9)));
});

test("selection writes the hidden form field the actions read", () => {
  assert.match(picker, /<input ref=\{hidden\} type="hidden" name="emoji" value=\{value\} \/>/);
  assert.match(picker, /const choose = \(e: string\) => \{ setValue\(e\); close\(\); \}/);
  assert.match(picker, /onClick=\{\(\) => choose\(e\)\}/);
  assert.match(picker, /aria-pressed=\{e === value\}/);
  assert.match(picker, /className="sheet"/);
  assert.match(picker, /className="sheet-body"/);
  assert.equal((forms.match(/<EmojiPicker/g) ?? []).length, 2, "new + edit list forms");
  assert.doesNotMatch(forms, /name="emoji"/);
});

test("touch targets >= 44px", () => {
  assert.match(css, /\.emoji-opt \{[^}]*min-width: 44px; min-height: 48px/);
  assert.match(css, /\.emoji-btn \{[^}]*min-width: 44px; min-height: 44px/);
});
