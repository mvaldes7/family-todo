"use client";
import { useActionState, useState } from "react";
import { blankError } from "@/lib/form-checks";
import { DEFAULT_COLORS } from "@/lib/validate";
import { ColorPicker } from "../color-picker";
import { createFamilyAction, type FormState } from "./actions";

export function OnboardingForm({ defaultName }: { defaultName: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(createFamilyAction, {});
  const [blank, setBlank] = useState<string | null>(null);
  return (
    <form action={action} className="grp stack" noValidate
      onSubmit={(e) => {
        const els = e.currentTarget.elements;
        const fam = els.namedItem("familyName") as HTMLInputElement, me = els.namedItem("displayName") as HTMLInputElement;
        const m = blankError(fam.value, "Family name") ?? blankError(me.value, "Your name");
        setBlank(m);
        if (m) { e.preventDefault(); (blankError(fam.value, "x") ? fam : me).focus(); }
      }}>
      <label>Family name<input name="familyName" defaultValue="Our Family" maxLength={40} required /></label>
      <label>Your name<input name="displayName" defaultValue={defaultName} maxLength={40} required /></label>
      <ColorPicker defaultColor={DEFAULT_COLORS.mike} />
      {(blank ?? state.error) && <p className="err" role="alert">{blank ?? state.error}</p>}
      <button className="btn primary" disabled={pending}>{pending ? "Creating…" : "Create family"}</button>
    </form>
  );
}
