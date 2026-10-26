"use server";
import { redirect } from "next/navigation";
import { createFamily } from "@/lib/family";
import { ValidationError } from "@/lib/validate";
import { getSessionUser } from "@/lib/server/auth";
import { withSessionUser } from "@/lib/server/data";

export type FormState = { error?: string };

export async function createFamilyAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await getSessionUser();
  if (!user) redirect("/sign-in?next=/onboarding");
  try {
    await withSessionUser((tx) =>
      createFamily(tx, { familyName: form.get("familyName"), displayName: form.get("displayName"), color: form.get("color") }),
    );
  } catch (e) {
    if (e instanceof ValidationError) return { error: e.message };
    if ((e as { code?: string }).code === "23505") return { error: "You're already in a family." };
    throw e;
  }
  redirect("/");
}
