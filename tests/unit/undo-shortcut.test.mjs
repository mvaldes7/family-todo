import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  addCommitted, isMacPlatform, isUndoShortcut, parseCommitted, pendingIsCommitted, undoAnnouncement,
} from "../../src/lib/pending-delete.ts";
import { isSameOriginRequest } from "../../src/lib/same-origin.ts";

const read = (path) => readFileSync(new URL("../../src/" + path, import.meta.url), "utf8");
const key = (extra = {}) => ({ key: "z", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...extra });

test("Ctrl+Z and Cmd+Z are undo shortcuts outside text fields", () => {
  assert.equal(isUndoShortcut(key({ ctrlKey: true }), { tagName: "A" }), true);
  assert.equal(isUndoShortcut(key({ metaKey: true }), { tagName: "BODY" }), true);
  assert.equal(isUndoShortcut(key({ ctrlKey: true, key: "Z" }), null), true);
  assert.equal(isUndoShortcut(key({ ctrlKey: true }), { tagName: "INPUT", type: "checkbox" }), true);
  assert.equal(isUndoShortcut(key(), { tagName: "A" }), false, "needs Ctrl or Cmd");
  assert.equal(isUndoShortcut(key({ ctrlKey: true, shiftKey: true }), null), false, "Ctrl+Shift+Z is redo");
  assert.equal(isUndoShortcut(key({ ctrlKey: true, altKey: true }), null), false);
  assert.equal(isUndoShortcut(key({ ctrlKey: true, key: "y" }), null), false);
});

test("the shortcut does not fire while typing in an input, textarea, select or contenteditable", () => {
  assert.equal(isUndoShortcut(key({ ctrlKey: true }), { tagName: "INPUT", type: "text" }), false);
  assert.equal(isUndoShortcut(key({ metaKey: true }), { tagName: "INPUT" }), false);
  assert.equal(isUndoShortcut(key({ ctrlKey: true }), { tagName: "TEXTAREA" }), false);
  assert.equal(isUndoShortcut(key({ ctrlKey: true }), { tagName: "SELECT" }), false);
  assert.equal(isUndoShortcut(key({ ctrlKey: true }), { tagName: "DIV", isContentEditable: true }), false);
});

test("the announcement names Control or Command depending on the platform", () => {
  assert.equal(undoAnnouncement(false), "Task deleted. Press Control+Z to undo.");
  assert.equal(undoAnnouncement(true), "Task deleted. Press Command+Z to undo.");
  assert.equal(isMacPlatform("MacIntel"), true);
  assert.equal(isMacPlatform("iPhone"), true);
  assert.equal(isMacPlatform("Win32"), false);
  assert.equal(isMacPlatform("Linux x86_64"), false);
});

test("a committed delete is remembered and its stored pending state is treated as stale", () => {
  assert.deepEqual(parseCommitted(null), []);
  assert.deepEqual(parseCommitted("bad"), []);
  assert.deepEqual(parseCommitted(JSON.stringify(["a", 2, "b"])), ["a", "b"]);
  const list = addCommitted(addCommitted([], "a"), "b");
  assert.deepEqual(list, ["a", "b"]);
  assert.deepEqual(addCommitted(list, "a"), ["b", "a"]);
  const p = { id: "a", from: "/", deadline: 0, focus: null };
  assert.equal(pendingIsCommitted(p, list), true);
  assert.equal(pendingIsCommitted({ ...p, id: "c" }, list), false);
  assert.equal(pendingIsCommitted(null, list), false);
});

test("hiding or closing the page commits the pending delete with a beacon and clears the pending state", () => {
  const host = read("app/delete-focus.tsx");
  assert.ok(host.includes('window.addEventListener("pagehide", commitOnLeave)'));
  assert.ok(host.includes('document.addEventListener("visibilitychange", onVisibility)'));
  assert.ok(host.includes('window.addEventListener("pageshow", onPageShow)'));
  assert.ok(host.includes("navigator.sendBeacon?.(COMMIT_DELETE_URL"));
  assert.ok(host.includes("keepalive: true"));
  const leave = host.slice(host.indexOf("const commitOnLeave"), host.indexOf("const onVisibility"));
  assert.ok(leave.indexOf("markCommitted(p.id)") < leave.indexOf("sendCommitBeacon(p.id)"));
  assert.ok(leave.includes("clearPendingUi(p)"));
  assert.ok(host.includes("if (!p || readCommitted().includes(p.id)) return;"), "undo refuses a committed delete");
});

test("the beacon route checks same origin, uses the session and deleteTask, and treats a missing task as done", () => {
  const route = read("app/api/tasks/commit-delete/route.ts");
  assert.ok(route.includes("isSameOriginRequest(req.headers, req.url)"));
  assert.ok(route.includes("withFamilyAlertWrite((s) => deleteTask(s, id))"));
  assert.ok(route.includes("e instanceof NotSignedInError"));
  assert.ok(route.includes("e instanceof ValidationError) return Response.json({ ok: true, deleted: false })"));
});

test("same-origin check for the beacon route", () => {
  const h = (o) => ({ get: (n) => o[n.toLowerCase()] ?? null });
  assert.equal(isSameOriginRequest(h({ origin: "https://family-todo-sable.vercel.app", host: "family-todo-sable.vercel.app" }), "https://family-todo-sable.vercel.app/api/tasks/commit-delete"), true);
  assert.equal(isSameOriginRequest(h({ origin: "https://evil.example", host: "family-todo-sable.vercel.app" }), "https://family-todo-sable.vercel.app/x"), false);
  assert.equal(isSameOriginRequest(h({ origin: "https://family-todo-sable.vercel.app", "x-forwarded-host": "other.example", host: "family-todo-sable.vercel.app" }), "https://x/"), false);
  assert.equal(isSameOriginRequest(h({ host: "family-todo-sable.vercel.app" }), "https://x/"), false, "no Origin and no same-origin fetch metadata");
  assert.equal(isSameOriginRequest(h({ host: "family-todo-sable.vercel.app", "sec-fetch-site": "same-origin" }), "https://x/"), true);
  assert.equal(isSameOriginRequest(h({ origin: "null", host: "family-todo-sable.vercel.app", "sec-fetch-site": "cross-site" }), "https://x/"), false);
});
