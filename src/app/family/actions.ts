"use server";
import { authBaseUrl } from "@/lib/config";
import { createInvite } from "@/lib/family";
import { ValidationError } from "@/lib/validate";
import { getSessionUser } from "@/lib/server/auth";
import { withSessionUser } from "@/lib/server/data";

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
