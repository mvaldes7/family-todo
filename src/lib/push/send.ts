// Core Web Push fan-out, with I/O injected so it can be tested against the real DB and a mocked sender.
import type { Queryable } from "../../db/with-user.ts";
import { forgetPushEndpoint, getPushTargets, type PushTarget } from "../data/push.ts";
import { payloadFor, type PushPayload } from "./payload.ts";

/** Who acted. Only ids: never a transaction (sends run later, on a fresh one). */
export type PushActor = { userId: string; familyId: string; tx?: never };
export type Vapid = { publicKey: string; privateKey: string; subject: string };
export type SendFn = (target: PushTarget, body: string, vapid: Vapid) => Promise<unknown>;
export type RunAs = <T>(userId: string, fn: (tx: Queryable) => Promise<T>) => Promise<T>;

export const PUSH_CONCURRENCY = 5;

export async function sendPush(
  actor: PushActor, recipients: string[], payload: PushPayload,
  deps: { vapid: Vapid | null; runAs: RunAs; sendOne: SendFn; log?: (msg: string) => void },
): Promise<{ sent: number; gone: number }> {
  const { vapid, runAs, sendOne, log = () => {} } = deps;
  if (!vapid || !recipients.length) return { sent: 0, gone: 0 };
  const ids = { userId: actor.userId, familyId: actor.familyId };
  const targets = await runAs(ids.userId, (tx) => getPushTargets({ ...ids, tx }, recipients));
  const full = JSON.stringify(payload), redacted = JSON.stringify(payloadFor(payload, true));
  const gone: string[] = [];
  let sent = 0;
  for (let i = 0; i < targets.length; i += PUSH_CONCURRENCY) {
    await Promise.all(targets.slice(i, i + PUSH_CONCURRENCY).map(async (t) => {
      try {
        await sendOne(t, t.hideDetails ? redacted : full, vapid);
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) gone.push(t.endpoint);
        else log(`push: send failed (status ${code ?? "none"})`);
      }
    }));
  }
  if (gone.length) await runAs(ids.userId, async (tx) => { for (const g of gone) await forgetPushEndpoint({ ...ids, tx }, g); });
  return { sent, gone: gone.length };
}
