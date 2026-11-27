"use server";
import { authBaseUrl } from "@/lib/config";
import { createInvite } from "@/lib/family";
import { ValidationError } from "@/lib/validate";
import { getSessionUser } from "@/lib/server/auth";
import { withFamily, withFamilyAlertWrite, withSessionUser } from "@/lib/server/data";
import { removeMember, renameFamily, updateMyProfile } from "@/lib/data/family-admin";
import { revalidatePath } from "next/cache";

export type InviteState = { link?: string; error?: string };

export async function createInviteAction(): Promise<InviteState> {
  const user = await getSessionUser();
  if (!user) return { error: "Sign in first." };
  try {
    const token = await withSessionUser(createInvite);
    const base = authBaseUrl() ?? "";
    return { link: `${base}/invite/${token}` };
  } catch (e) {
    if (e instanceof ValidationError) return { error: e.message };
    throw e;
  }
}

export type FamilyFormState = { error?: string; ok?: string };

async function run(fn: Parameters<typeof withFamily>[0], ok: string, inFamily = withFamily): Promise<FamilyFormState> {
  try {
    await inFamily(fn);
  } catch (e) {
    if (e instanceof ValidationError) return { error: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok };
}

export async function renameFamilyAction(_: FamilyFormState, form: FormData): Promise<FamilyFormState> {
  return run((s) => renameFamily(s, form.get("name")), "Family renamed.");
}

export async function updateProfileAction(_: FamilyFormState, form: FormData): Promise<FamilyFormState> {
  return run((s) => updateMyProfile(s, { displayName: form.get("displayName"), color: form.get("color") }), "Saved.");
}

export async function removeMemberAction(_: FamilyFormState, form: FormData): Promise<FamilyFormState> {
  return run((s) => removeMember(s, form.get("userId")), "Member removed. Their tasks are now Together.", withFamilyAlertWrite);
}
