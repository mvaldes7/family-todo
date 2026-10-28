"use client";
import { useActionState, useState } from "react";
import { blankError } from "@/lib/form-checks";
import { ColorPicker } from "../color-picker";
import { removeMemberAction, renameFamilyAction, updateProfileAction, type FamilyFormState } from "./actions";

const Msg = ({ s }: { s: FamilyFormState }) =>
  s.error ? <p className="err" role="alert">{s.error}</p> : s.ok ? <p className="ok" role="status">{s.ok}</p> : null;

export function RenameFamilyForm({ name }: { name: string }) {
  const [state, action, pending] = useActionState<FamilyFormState, FormData>(renameFamilyAction, {});
  const [blank, setBlank] = useState<string | null>(null);
  return (
    <form action={action} className="stack" noValidate
      onSubmit={(e) => { const f = e.currentTarget.elements.namedItem("name") as HTMLInputElement; const m = blankError(f.value, "Family name"); setBlank(m); if (m) { e.preventDefault(); f.focus(); } }}>
      <label>Family name<input name="name" defaultValue={name} required maxLength={60} autoComplete="off" aria-invalid={!!blank} onInput={() => setBlank(null)} /></label>
      {blank ? <p className="err" role="alert">{blank}</p> : null}
      <button className="btn secondary signout" disabled={pending}>{pending ? "Saving…" : "Rename family"}</button>
      <Msg s={state} />
    </form>
  );
}

export function ProfileForm({ displayName, color }: { displayName: string; color: string }) {
  const [state, action, pending] = useActionState<FamilyFormState, FormData>(updateProfileAction, {});
  return (
    <form action={action} className="stack">
      <label>Your name<input name="displayName" defaultValue={displayName} required maxLength={40} autoComplete="nickname" /></label>
      <ColorPicker defaultColor={color} />
      <button className="btn primary signout" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
      <Msg s={state} />
    </form>
  );
}

/** Two-step: Remove → inline confirm (Remove / Cancel). */
export function RemoveMember({ userId, name }: { userId: string; name: string }) {
  const [confirming, setConfirming] = useState(false);
  const [state, action, pending] = useActionState<FamilyFormState, FormData>(removeMemberAction, {});
  if (!confirming) {
    return <button type="button" className="link danger-text tap" onClick={() => setConfirming(true)}>Remove</button>;
  }
  return (
    <form action={action} className="confirm-remove" role="group" aria-label={`Remove ${name}`}>
      <input type="hidden" name="userId" value={userId} />
      <p>Remove {name}? They lose access right away and their tasks become Together.</p>
      <div className="edit-actions">
        <button type="button" className="btn sm secondary" onClick={() => setConfirming(false)} disabled={pending}>Cancel</button>
        <button className="btn sm danger" disabled={pending}>{pending ? "Removing…" : `Remove ${name}`}</button>
      </div>
      <Msg s={state} />
    </form>
  );
}
