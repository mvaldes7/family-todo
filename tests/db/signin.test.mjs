// Sign-in + family flows against CI Postgres, as the app_rw role. Sessions are simulated
// through Better Auth's own adapter (no Google round-trip).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import pg from "pg";
import { createAuth } from "../../src/lib/server/auth-core.ts";
import { withUser, assertRestrictedRole, OwnerConnectionError } from "../../src/db/with-user.ts";
import { createFamily, createInvite, acceptInvite, getMembership, listMembers } from "../../src/lib/family.ts";

const OWNER_URL = process.env.DATABASE_URL;
const PW = "ci-only-" + randomBytes(6).toString("hex");
const SECRET = "ci-only-secret-" + randomBytes(16).toString("hex");
let owner, pool, auth, ctx;

before(async () => {
  owner = new pg.Client({ connectionString: OWNER_URL });
  await owner.connect();
  await owner.query(`alter role app_rw login password '${PW}'`);
  await owner.query(`delete from family_members; delete from invites; delete from families; delete from "user" where email like '%@signin.test'`);
  const u = new URL(OWNER_URL);
  u.username = "app_rw";
  u.password = PW;
  pool = new pg.Pool({ connectionString: u.toString(), max: 3 });
  auth = createAuth({ pool, secret: SECRET, baseURL: "http://localhost:3000", google: { clientId: "ci", clientSecret: "ci" } });
  ctx = await auth.$context;
});
after(async () => { await pool?.end(); await owner?.end(); });

async function signIn(email, name) {
  const user = await ctx.internalAdapter.createUser({ email, name, emailVerified: true });
  const session = await ctx.internalAdapter.createSession(user.id);
  const sig = createHmac("sha256", SECRET).update(session.token).digest("base64");
  const cookie = `better-auth.session_token=${encodeURIComponent(`${session.token}.${sig}`)}`;
  return { user, cookie };
}

const asUser = async (id, fn) => {
  const c = await pool.connect();
  try { await assertRestrictedRole(c); return await withUser(c, id, fn); } finally { c.release(); }
};

let mike, wife, stranger, link;

test("Better Auth writes users/sessions through the app_rw connection", async () => {
  mike = await signIn("mike@signin.test", "Mike Valdes");
  wife = await signIn("wife@signin.test", "Wife");
  stranger = await signIn("stranger@signin.test", "Stranger");
  const s = await auth.api.getSession({ headers: new Headers({ cookie: mike.cookie }) });
  assert.equal(s?.user.email, "mike@signin.test");
  const none = await auth.api.getSession({ headers: new Headers({ cookie: "better-auth.session_token=forged.sig" }) });
  assert.equal(none, null);
});

test("the owner connection is refused by the runtime guard", async () => {
  await assert.rejects(assertRestrictedRole(owner), OwnerConnectionError);
});

test("onboarding: create family, owner membership with chosen color", async () => {
  assert.equal(await asUser(mike.user.id, getMembership), null);
  await asUser(mike.user.id, (tx) => createFamily(tx, { familyName: "Valdes", displayName: "Mike", color: "#3b7bf6" }));
  const m = await asUser(mike.user.id, getMembership);
  assert.equal(m.role, "owner");
  assert.equal(m.color, "#3b7bf6");
  await assert.rejects(asUser(mike.user.id, (tx) => createFamily(tx, { familyName: "Second", displayName: "Mike", color: "#3b7bf6" })));
});

test("owner creates invite link; only the hash is stored", async () => {
  link = await asUser(mike.user.id, createInvite);
  const { rows } = await owner.query("select token_hash from invites");
  assert.equal(rows.length, 1);
  assert.notEqual(rows[0].token_hash, link);
  assert.ok(!JSON.stringify(rows).includes(link));
});

test("accept invite: wife joins, sees both members, non-owner can't mint invites", async () => {
  await asUser(wife.user.id, (tx) => acceptInvite(tx, { token: link, displayName: "Wife", color: "#ec4f9a" }));
  const members = await asUser(wife.user.id, listMembers);
  assert.deepEqual(members.map((m) => [m.displayName, m.color, m.role]), [["Mike", "#3b7bf6", "owner"], ["Wife", "#ec4f9a", "member"]]);
  await assert.rejects(asUser(wife.user.id, createInvite), /Only the family owner/);
});

test("used, bogus, and cross-family access fail", async () => {
  await assert.rejects(asUser(stranger.user.id, (tx) => acceptInvite(tx, { token: link, displayName: "S", color: "#111111" })), /invalid, used, or expired/);
  await assert.rejects(asUser(stranger.user.id, (tx) => acceptInvite(tx, { token: "x".repeat(43), displayName: "S", color: "#111111" })), /invalid, used, or expired/);
  assert.deepEqual(await asUser(stranger.user.id, listMembers), []);
  assert.equal(await asUser(stranger.user.id, getMembership), null);
});
