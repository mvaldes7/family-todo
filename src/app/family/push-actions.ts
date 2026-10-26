"use server";
import { deletePushSubscription, savePushSubscription, type SubscriptionInput } from "@/lib/data/push";
import { withFamily } from "@/lib/server/data";
import { ValidationError } from "@/lib/validate";

export type PushResult = { error?: string };

export async function subscribePushAction(sub: SubscriptionInput): Promise<PushResult> {
  try {
    await withFamily((s) => savePushSubscription(s, sub));
    return {};
  } catch (e) {
    if (e instanceof ValidationError) return { error: e.message };
    return { error: "Couldn't turn on notifications. Try again." };
  }
}

export async function unsubscribePushAction(endpoint: string): Promise<PushResult> {
  try {
    await withFamily((s) => deletePushSubscription(s, endpoint));
    return {};
  } catch {
    return { error: "Couldn't turn off notifications. Try again." };
  }
}
