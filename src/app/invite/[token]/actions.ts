"use server";
import { redirect } from "next/navigation";
import { acceptInvite } from "@/lib/family";
import { ValidationError } from "@/lib/validate";
import { getSessionUser } from "@/lib/server/auth";
import { withSessionUser } from "@/lib/server/data";

export type FormState = { error?: string };

export async function acceptInviteAction(_: FormState, form: FormData): Promise<FormState> {
  const token = String(form.get("token") ?? "");
  const user = await getSessionUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(`/invite/${token}`)}`);
  try {
    await withSessionUser((tx) => acceptInvite(tx, { token, displayName: form.get("displayName"), color: form.get("color") }));
  } catch (e) {
    if (e instanceof ValidationError) return { error: e.message };
    throw e;
  }
  redirect("/");
}
