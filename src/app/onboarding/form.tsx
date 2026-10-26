"use client";
import { useActionState } from "react";
import { DEFAULT_COLORS } from "@/lib/validate";
import { ColorPicker } from "../color-picker";
import { createFamilyAction, type FormState } from "./actions";

export function OnboardingForm({ defaultName }: { defaultName: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(createFamilyAction, {});
  return (
    <form action={action} className="grp stack">
      <label>Family name<input name="familyName" defaultValue="Our Family" maxLength={40} required /></label>
      <label>Your name<input name="displayName" defaultValue={defaultName} maxLength={40} required /></label>
      <ColorPicker defaultColor={DEFAULT_COLORS.mike} />
      {state.error && <p className="err" role="alert">{state.error}</p>}
      <button className="btn primary" disabled={pending}>{pending ? "Creating…" : "Create family"}</button>
    </form>
  );
}
