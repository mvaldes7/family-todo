"use client";
import { useActionState } from "react";
import { DEFAULT_COLORS } from "@/lib/validate";
import { ColorPicker } from "../../color-picker";
import { acceptInviteAction, type FormState } from "./actions";

export function AcceptForm({ token, defaultName }: { token: string; defaultName: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(acceptInviteAction, {});
  return (
    <form action={action} className="grp stack">
      <input type="hidden" name="token" value={token} />
      <label>Your name<input name="displayName" defaultValue={defaultName} maxLength={40} required /></label>
      <ColorPicker defaultColor={DEFAULT_COLORS.emma} />
      {state.error && <p className="err" role="alert">{state.error}</p>}
      <button className="btn primary" disabled={pending}>{pending ? "Joining…" : "Join family"}</button>
    </form>
  );
}
