"use client";
import { useActionState } from "react";
import { createInviteAction, type InviteState } from "./actions";

export function InviteButton() {
  const [state, action, pending] = useActionState<InviteState>(createInviteAction, {});
  return (
    <form action={action} className="stack">
      <button className="btn primary" disabled={pending}>{pending ? "Creating…" : "Create invite link"}</button>
      {state.link && (
        <>
          <input readOnly value={state.link} aria-label="Invite link" onFocus={(e) => e.currentTarget.select()} />
          <p className="empty">Works once, expires in 7 days. Send it to your partner.</p>
        </>
      )}
      {state.error && <p className="err" role="alert">{state.error}</p>}
    </form>
  );
}
