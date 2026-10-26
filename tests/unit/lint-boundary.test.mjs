import { test } from "node:test";
import assert from "node:assert/strict";
import { ESLint } from "eslint";

const eslint = new ESLint({ cwd: process.cwd() });
const ruleErrors = async (code, filePath) =>
  (await eslint.lintText(code, { filePath }))[0].messages.filter((m) => m.ruleId === "no-restricted-imports");

test("app code can't import the raw pool, pg, or withUser", async () => {
  for (const src of [
    `import { runAsUser } from "@/lib/server/db"; export const x = runAsUser;`,
    `import pg from "pg"; export const x = pg;`,
    `import { withUser } from "@/db/with-user"; export const x = withUser;`,
  ]) {
    assert.equal((await ruleErrors(src, "src/app/x.ts")).length, 1, src);
    assert.equal((await ruleErrors(src, "src/lib/data/x.ts")).length, 1, src);
  }
});

test("the sanctioned paths are allowed", async () => {
  assert.equal((await ruleErrors(`import { withFamily } from "@/lib/server/data"; export const x = withFamily;`, "src/app/x.ts")).length, 0);
  assert.equal((await ruleErrors(`import type { Queryable } from "../../db/with-user.ts"; export type X = Queryable;`, "src/lib/data/x.ts")).length, 0);
  assert.equal((await ruleErrors(`import { Pool } from "pg"; export const x = Pool;`, "src/lib/server/db.ts")).length, 0);
});
