import { cleanEmoji, ValidationError } from "./validate.ts";

/** Curated list emojis: household, errands, money, kids. Each is a single grapheme. */
export const EMOJI_CHOICES = [
  "📋", "🏠", "🧹", "🧺", "🧽", "🛏️", "🛁", "🍳", "🍽️", "🪴",
  "🔧", "🐶", "🐱", "🛒", "🥦", "🍎", "🥛", "🍞", "💊", "🚗",
  "⛽", "📦", "📮", "🏦", "💰", "💳", "🧾", "📈", "🎁", "✈️",
  "👶", "🧸", "🎒", "📚", "✏️", "⚽", "🎨", "🎂", "🎉", "❤️",
] as const;

const seg = new Intl.Segmenter(undefined, { granularity: "grapheme" });
/** True when s is exactly one grapheme containing a pictographic emoji. */
export function isSingleEmoji(s: string): boolean {
  return [...seg.segment(s)].length === 1 && /\p{Extended_Pictographic}/u.test(s);
}

/** Validate a typed custom emoji with the same rules the server uses (cleanEmoji). */
export function parseCustomEmoji(raw: string): { value: string } | { error: string } {
  if (!raw.trim()) return { error: "Type an emoji." };
  try { return { value: cleanEmoji(raw) }; }
  catch (e) { return { error: e instanceof ValidationError ? e.message : "Pick an emoji." }; }
}
