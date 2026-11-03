import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// my-tasks/page.tsx is a Server Component; functions can't be passed as props to Client Components (PR #38 regression).
const page = readFileSync(new URL("../../src/app/my-tasks/page.tsx", import.meta.url), "utf8");
const search = readFileSync(new URL("../../src/app/my-tasks/search.tsx", import.meta.url), "utf8");

test("my-tasks page passes no inline function props", () => {
  const fnProps = page.match(/\b\w+=\{\s*(?:async\s*)?(?:\([^)]*\)|\w+)\s*=>/g) ?? [];
  assert.deepEqual(fnProps, []);
  assert.doesNotMatch(page, /\bhead=/);
});

test("SearchSection renders its own header from serializable props", () => {
  assert.doesNotMatch(search, /head\s*[:?]/);
  assert.match(search, /variant\?: "done"/);
  assert.match(search, /<p className="sec">\{label\} · \{n\}<\/p>/);
  assert.match(search, /<h2 className="sec">\{label\} · \{n\}\{range \? <span className="sec-range"> · \{range\}<\/span> : null\}<\/h2>/);
});
