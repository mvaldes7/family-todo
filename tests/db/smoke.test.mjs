import { test } from "node:test";
import assert from "node:assert/strict";
import pg from "pg";

test("database reachable after migrations", async () => {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    const { rows } = await client.query("select current_setting('server_version_num')::int as v");
    assert.ok(rows[0].v >= 170000, `expected Postgres 17+, got ${rows[0].v}`);
  } finally {
    await client.end();
  }
});
