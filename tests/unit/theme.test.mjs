import { test } from "node:test";
import assert from "node:assert/strict";
import { theme, tabs } from "../../src/lib/theme.ts";

test("person colors match the approved mockup colors", () => {
  assert.equal(theme.mike, "#3b7bf6");
  assert.equal(theme.wife, "#ec4f9a");
});

test("tab bar has the five mockup tabs in order", () => {
  assert.deepEqual(tabs.map((t) => t.label), ["Today", "My Tasks", "Matrix", "Activity", "Lists"]);
});
