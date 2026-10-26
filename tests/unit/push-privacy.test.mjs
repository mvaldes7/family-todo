import { test } from "node:test";
import assert from "node:assert/strict";
import { assignedPayload, commentPayload, payloadFor, redactPayload } from "../../src/lib/push/payload.ts";

test("redaction: generic title/body, no task title or comment, same task link", () => {
  const p = commentPayload("Mike", "t1", "Secret surprise party", "buy the cake");
  const r = redactPayload(p);
  assert.deepEqual(r, { title: "Family To-Do", body: "You have a new update", url: "/tasks/t1" });
  const s = JSON.stringify(r);
  assert.ok(!s.includes("Secret") && !s.includes("cake") && !s.includes("Mike"));
});

test("payloadFor: only redacts when the device opted in", () => {
  const p = assignedPayload("Mike", "t2", "Milk");
  assert.equal(payloadFor(p, false), p);
  assert.equal(payloadFor(p, true).body, "You have a new update");
  assert.equal(payloadFor(p, true).url, "/tasks/t2");
});
