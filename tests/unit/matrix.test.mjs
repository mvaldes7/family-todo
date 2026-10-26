import { test } from "node:test";
import assert from "node:assert/strict";
import { pickPerson, placeTasks, quadrantOf, QUADRANTS } from "../../src/lib/matrix.ts";

const t = (id, { imp = false, urg = false, who = null, done = null } = {}) => ({ id, important: imp, isUrgent: urg, assigneeId: who, completedAt: done });
const ids = (xs) => xs.map((x) => x.id);

test("quadrant placement by flags", () => {
  assert.equal(quadrantOf({ important: true, isUrgent: true }), "do");
  assert.equal(quadrantOf({ important: true, isUrgent: false }), "plan");
  assert.equal(quadrantOf({ important: false, isUrgent: true }), "delegate");
  assert.equal(quadrantOf({ important: false, isUrgent: false }), "drop");
  assert.deepEqual(QUADRANTS.map((q) => [q.n, q.label]), [[1, "Urgent & important"], [2, "Important, not urgent"], [3, "Urgent, not important"], [4, "Neither"]]);
});

test("per person: own + Together, open only, order kept", () => {
  const tasks = [t("a", { imp: true, urg: true, who: "m" }), t("b", { imp: true, who: "e" }), t("c", { urg: true }),
    t("d", { who: "m" }), t("e", { imp: true, urg: true, who: "m", done: new Date() }), t("f", { imp: true, urg: true })];
  const m = placeTasks(tasks, "m");
  assert.deepEqual([ids(m.do), ids(m.plan), ids(m.delegate), ids(m.drop)], [["a", "f"], [], ["c"], ["d"]]);
  const e = placeTasks(tasks, "e");
  assert.deepEqual([ids(e.do), ids(e.plan), ids(e.delegate), ids(e.drop)], [["f"], ["b"], ["c"], []]);
  assert.deepEqual(placeTasks([], "m"), { do: [], plan: [], delegate: [], drop: [] });
});

test("person switch only to a family member; otherwise me", () => {
  assert.equal(pickPerson("e", ["m", "e"], "m"), "e");
  assert.equal(pickPerson("stranger", ["m", "e"], "m"), "m");
  assert.equal(pickPerson(undefined, ["m", "e"], "m"), "m");
  assert.equal(pickPerson(["e"], ["m", "e"], "m"), "m");
});
