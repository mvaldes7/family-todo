import "server-only";
import webpush from "web-push";
import { isSummarySendEnabled } from "../daily-summary.ts";
import type { SendFn } from "../push/send.ts";
import { syncAlertGateLater } from "./alert-gate.ts";
import { runAsSystem, runAsUser } from "./db.ts";
import { getVapid } from "./push.ts";
import { runDailySummary } from "./daily-summary-core.ts";

const sendOne: SendFn = (t, body, vapid) => webpush.sendNotification(
  { endpoint: t.endpoint, keys: { p256dh: t.p256dh, auth: t.auth } }, body,
  { vapidDetails: vapid, TTL: 60 * 60 * 3, timeout: 10_000 },
);

export const runDailySummaryNow = (now: Date) => runDailySummary(now, {
  vapid: getVapid(), sendEnabled: isSummarySendEnabled(), runAsSystem, runAs: runAsUser, sendOne,
  log: (m) => console.error(m), afterMember: (ids) => syncAlertGateLater(ids, { opportunistic: true }),
});
