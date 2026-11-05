"use server";
import { setSummaryPrefs } from "@/lib/data/daily-summary";
import { withFamily } from "@/lib/server/data";
import { ValidationError } from "@/lib/validate";

export async function setSummaryPrefsAction(enabled: boolean, timeZone: string): Promise<{ error?: string }> {
  try {
    await withFamily((s) => setSummaryPrefs(s, { enabled: enabled === true, timeZone }));
    return {};
  } catch (e) {
    if (e instanceof ValidationError) return { error: e.message };
    return { error: "Couldn't save that setting. Try again." };
  }
}
