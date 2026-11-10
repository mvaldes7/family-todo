"use server";
import { setTaskAlertsEnabled } from "@/lib/data/task-alerts";
import { withFamily } from "@/lib/server/data";

export async function setTaskAlertsAction(enabled: boolean): Promise<{ error?: string }> {
  try {
    await withFamily((s) => setTaskAlertsEnabled(s, enabled === true));
    return {};
  } catch {
    return { error: "Couldn't save that setting. Try again." };
  }
}
