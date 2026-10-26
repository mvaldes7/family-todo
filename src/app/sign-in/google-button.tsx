"use client";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

export function GoogleButton({ next }: { next: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <>
      <button
        className="btn primary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setErr(null);
          const r = await authClient.signIn.social({ provider: "google", callbackURL: next });
          if (r?.error) {
            setErr(r.error.message ?? "Sign-in failed. Try again.");
            setBusy(false);
          }
        }}
      >
        {busy ? "Opening Google…" : "Continue with Google"}
      </button>
      {err && <p className="err" role="alert">{err}</p>}
    </>
  );
}
