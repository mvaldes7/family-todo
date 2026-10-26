import "server-only";
// Web Push sending. Fire-and-forget after the user's action has committed: never throws, never blocks.
import { after } from "next/server";
import webpush from "web-push";
import type { Scope } from "../data/scope.ts";
import { forgetPushEndpoint, getPushTargets } from "../data/push.ts";
import type { PushPayload } from "../push/payload.ts";
import { runAsUser } from "./db.ts";

export type Vapid = { publicKey: string; privateKey: string; subject: string };

export function getVapid(env: Record<string, string | undefined> = process.env): Vapid | null {
  const publicKey = env.VAPID_PUBLIC_KEY || env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = env.VAPID_PRIVATE_KEY, subject = env.VAPID_SUBJECT;
  return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null;
}

/** Public key for the client toggle, or null when push isn't configured (toggle hidden). */
export const vapidPublicKey = () => getVapid()?.publicKey ?? null;

async function send(actor: Pick<Scope, "userId" | "familyId">, recipients: string[], payload: PushPayload) {
  const vapid = getVapid();
  if (!vapid || !recipients.length) return;
  const scope = (fn: (s: Scope) => Promise<void>) => runAsUser(actor.userId, (tx) => fn({ tx, ...actor }));
  let targets: Awaited<ReturnType<typeof getPushTargets>> = [];
  await scope(async (s) => { targets = await getPushTargets(s, recipients); });
  const gone: string[] = [];
  await Promise.all(targets.map(async (t) => {
    try {
      await webpush.sendNotification(
        { endpoint: t.endpoint, keys: { p256dh: t.p256dh, auth: t.auth } },
        JSON.stringify(payload),
        { vapidDetails: vapid, TTL: 60 * 60 * 24, timeout: 10_000 },
      );
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) gone.push(t.endpoint);
    }
  }));
  if (gone.length) await scope(async (s) => { for (const g of gone) await forgetPushEndpoint(s, g); });
}

/** Schedule a push to run after the response; errors are swallowed (logged without personal data). */
export function notifyLater(actor: Pick<Scope, "userId" | "familyId">, recipients: string[], payload: PushPayload): void {
  if (!recipients.length || !getVapid()) return;
  const run = () => send(actor, recipients, payload).catch(() => console.error("push: send failed"));
  try { after(run); } catch { void run(); }
}
