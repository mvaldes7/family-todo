import { test } from "node:test";
import assert from "node:assert/strict";
import { assignmentRecipients, commentRecipients, togetherCompletionRecipients } from "../../src/lib/push/recipients.ts";
import { assignedPayload, commentPayload } from "../../src/lib/push/payload.ts";
import { pushSupport, urlBase64ToBytes } from "../../src/lib/push/support.ts";
import { cleanSubscription } from "../../src/lib/data/push.ts";

const members = ["mike", "ana", "kid"];

test("assignment: only the new assignee, never the actor, only on change", () => {
  assert.deepEqual(assignmentRecipients("mike", null, "ana"), ["ana"]);
  assert.deepEqual(assignmentRecipients("mike", "kid", "ana"), ["ana"], "reassignment notifies the new assignee only");
  assert.deepEqual(assignmentRecipients("mike", null, "mike"), [], "self-assignment");
  assert.deepEqual(assignmentRecipients("mike", "ana", "ana"), [], "unchanged");
  assert.deepEqual(assignmentRecipients("mike", "ana", null), [], "moved to Together");
});

test("comment: task assignee and creator, minus the commenter", () => {
  assert.deepEqual(commentRecipients("mike", { assigneeId: "ana", createdBy: "mike" }), ["ana"]);
  assert.deepEqual(commentRecipients("ana", { assigneeId: "ana", createdBy: "mike" }), ["mike"]);
  assert.deepEqual(commentRecipients("kid", { assigneeId: "ana", createdBy: "mike" }).sort(), ["ana", "mike"]);
  assert.deepEqual(commentRecipients("mike", { assigneeId: "mike", createdBy: "mike" }), [], "own task, own comment");
  assert.deepEqual(commentRecipients("ana", { assigneeId: null, createdBy: "mike" }), ["mike"], "Together task: creator");
});

test("Together completion: everyone else; not assigned tasks, reopen, or already done", () => {
  const open = { assigneeId: null, createdBy: "ana", completedAt: null };
  assert.deepEqual(togetherCompletionRecipients("mike", open, true, members), ["ana", "kid"]);
  assert.deepEqual(togetherCompletionRecipients("mike", open, false, members), [], "reopen");
  assert.deepEqual(togetherCompletionRecipients("mike", { ...open, completedAt: new Date() }, true, members), [], "already done");
  assert.deepEqual(togetherCompletionRecipients("mike", { ...open, assigneeId: "ana" }, true, members), [], "not Together");
  assert.deepEqual(togetherCompletionRecipients("mike", open, true, ["mike"]), [], "alone in family");
});

test("payloads link to the task and clip long text", () => {
  assert.equal(assignedPayload("Mike", "t1", "Milk").url, "/tasks/t1");
  const c = commentPayload("Mike", "t1", "Milk", "x".repeat(500));
  assert.ok(c.body.length <= 140 && c.body.endsWith("…"));
});

test("support: iOS without PushManager gets the Home Screen hint; keys decode", () => {
  assert.equal(pushSupport({ navigator: { userAgent: "iPhone OS 18", serviceWorker: {} }, Notification: {} }), "ios-needs-install");
  assert.equal(pushSupport({ navigator: { userAgent: "Firefox" } }), "unsupported");
  assert.equal(pushSupport({ navigator: { userAgent: "x", serviceWorker: {} }, PushManager: {}, Notification: {} }), "supported");
  assert.deepEqual([...urlBase64ToBytes("AQID_-8")], [1, 2, 3, 255, 239]);
});

test("subscription input validation", () => {
  assert.throws(() => cleanSubscription({ endpoint: "http://x", p256dh: "a", auth: "b" }), /Invalid/);
  assert.throws(() => cleanSubscription({ endpoint: "https://x", p256dh: "", auth: "b" }), /Invalid/);
  assert.equal(cleanSubscription({ endpoint: "https://x", p256dh: "a", auth: "b", userAgent: "u".repeat(900) }).userAgent.length, 512);
});
