"use client";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

/** Better Auth sign-out, then a full navigation to /sign-in (drops any cached signed-in RSC payloads). No confirm. */
export function SignOutButton() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <>
      <button
        type="button"
        className="btn secondary signout"
        disabled={busy}
        onClick={async () => {
          setBusy(true); setErr("");
          const r = await authClient.signOut();
          if (r.error) { setBusy(false); setErr("Couldn't sign out. Try again."); return; }
          window.location.replace("/sign-in");
        }}
      >
        {busy ? "Signing out…" : "Sign out"}
      </button>
      {err ? <p className="err" role="alert">{err}</p> : null}
    </>
  );
}
