// QA signed-out fixes: safe ?next=, sign-in redirects keep deep links, nav hidden when signed out, 44px tap targets.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { safeNext, signInHref } from "../../src/lib/validate.ts";
import { showTabBar } from "../../src/lib/nav.ts";

test("safeNext accepts same-origin relative paths", () => {
  for (const ok of ["/", "/my-tasks", "/my-tasks?who=everyone&range=week", "/lists/0b7c", "/tasks/abc?from=%2Flists", "/invite/tok_123", "/a%2F%2Fb"])
    assert.equal(safeNext(ok), ok);
});

test("safeNext rejects open-redirect and junk values", () => {
  const bad = [
    "//evil.com", "///evil.com", "/\\evil.com", "\\\\evil.com", "/\\/evil.com", "https://evil.com", "http:/evil.com",
    "javascript:alert(1)", "/javascript:alert(1)", "evil.com", "my-tasks", "", " /lists", "/lists\n", "/\t/evil.com",
    "/foo//bar", "/x" + "a".repeat(600), null, undefined, 42, ["/"], { toString: () => "/" },
  ];
  for (const b of bad) assert.equal(safeNext(b), "/", `should reject ${JSON.stringify(String(b)).slice(0, 40)}`);
  assert.equal(safeNext("//evil.com", "/lists"), "/lists", "custom fallback");
});

test("signInHref keeps deep links, drops / and unsafe values", () => {
  assert.equal(signInHref("/"), "/sign-in");
  assert.equal(signInHref("/my-tasks"), "/sign-in?next=%2Fmy-tasks");
  assert.equal(signInHref("/lists"), "/sign-in?next=%2Flists");
  assert.equal(signInHref("/tasks/abc?from=%2Flists"), "/sign-in?next=%2Ftasks%2Fabc%3Ffrom%3D%252Flists");
  assert.equal(signInHref("//evil.com"), "/sign-in");
  assert.equal(signInHref("https://evil.com"), "/sign-in");
});

test("every gated page passes its own path to gate(); /activity and /matrix are gated", () => {
  const pages = {
    "src/app/page.tsx": '"/"', "src/app/my-tasks/page.tsx": "/my-tasks", "src/app/lists/page.tsx": '"/lists"',
    "src/app/lists/[id]/page.tsx": "`/lists/${", "src/app/tasks/[id]/page.tsx": "`/tasks/${",
    "src/app/activity/page.tsx": '"/activity"', "src/app/matrix/page.tsx": '"/matrix"',
  };
  for (const [f, path] of Object.entries(pages)) {
    const src = readFileSync(f, "utf8");
    const call = src.match(/gate\(s,[^;]*\);/)?.[0];
    assert.ok(call, `${f} calls gate()`);
    assert.ok(call.includes(path), `${f} passes ${path}`);
  }
  assert.match(readFileSync("src/app/gate.tsx", "utf8"), /redirect\(signInHref\(here\)\)/);
  assert.match(readFileSync("src/app/sign-in/page.tsx", "utf8"), /safeNext\(/, "sign-in re-validates next");
  assert.match(readFileSync("src/app/sign-in/google-button.tsx", "utf8"), /callbackURL: next/, "next carried through OAuth");
});

test("bottom nav: hidden when signed out and on auth/onboarding pages", () => {
  assert.equal(showTabBar(false, "/"), false);
  assert.equal(showTabBar(false, "/some-404"), false);
  assert.equal(showTabBar(true, "/sign-in"), false);
  assert.equal(showTabBar(true, "/onboarding"), false);
  assert.equal(showTabBar(true, "/invite/x"), false);
  assert.equal(showTabBar(true, "/"), true);
  assert.equal(showTabBar(true, "/tasks/1"), true);
  assert.equal(showTabBar(true, "/sign-inx"), true);
});

test("bottom nav tap targets are at least 44px tall", () => {
  const css = readFileSync("src/app/globals.css", "utf8");
  const rule = css.match(/\.tabbar a \{([^}]*)\}/)[1];
  const h = Number(rule.match(/min-height:\s*(\d+)px/)?.[1]);
  assert.ok(h >= 44, `min-height ${h}px`);
});
