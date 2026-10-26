import "server-only";
// Web Push sending. Fire-and-forget after the user's action has committed: never throws, never blocks.
import { after } from "next/server";
import webpush from "web-push";
import type { PushPayload } from "../push/payload.ts";
import { sendPush, type PushActor, type SendFn, type Vapid } from "../push/send.ts";
import { runAsUser } from "./db.ts";

export function getVapid(env: Record<string, string | undefined> = process.env): Vapid | null {
  const publicKey = env.VAPID_PUBLIC_KEY, privateKey = env.VAPID_PRIVATE_KEY, subject = env.VAPID_SUBJECT;
  return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null;
}

/** Public key for the client toggle (passed as a prop), or null when push isn't configured (toggle hidden). */
export const vapidPublicKey = () => getVapid()?.publicKey ?? null;

const sendOne: SendFn = (t, body, vapid) => webpush.sendNotification(
  { endpoint: t.endpoint, keys: { p256dh: t.p256dh, auth: t.auth } }, body,
  { vapidDetails: vapid, TTL: 60 * 60 * 24, timeout: 10_000 },
);

/** Schedule a push after the response. Pass ids only: the send opens its own transaction as the actor. */
export function notifyLater(actor: PushActor, recipients: string[], payload: PushPayload): void {
  const vapid = getVapid();
  if (!recipients.length || !vapid) return;
  const ids = { userId: actor.userId, familyId: actor.familyId };
  const run = () => sendPush(ids, recipients, payload, { vapid, runAs: runAsUser, sendOne, log: (m) => console.error(m) })
    .then(() => {}, (e) => console.error(`push: failed (${e instanceof Error ? e.name : "error"})`));
  try { after(run); } catch { void run(); }
}
