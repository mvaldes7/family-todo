import { test } from "node:test";
import assert from "node:assert/strict";
import { editReducer } from "../../src/app/list-edit-state.ts";

test("list edit row: opens, closes on successful save, stays open on error, cancel closes", () => {
  let e = editReducer(false, { type: "result", state: {}, prevOk: 0 }); // initial mount
  assert.equal(e, false);
  e = editReducer(e, { type: "open" });
  assert.equal(e, true);
  e = editReducer(e, { type: "result", state: { error: "List name must be 1-40 characters." }, prevOk: 0 });
  assert.equal(e, true, "error keeps the form open");
  e = editReducer(e, { type: "result", state: { ok: 1 }, prevOk: 0 });
  assert.equal(e, false, "successful save closes");
  e = editReducer(true, { type: "result", state: { ok: 1 }, prevOk: 1 });
  assert.equal(e, true, "re-opening after a save isn't closed by the stale result");
  assert.equal(editReducer(true, { type: "cancel" }), false);
});
