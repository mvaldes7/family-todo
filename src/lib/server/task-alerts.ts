import "server-only";
import webpush from "web-push";
import { authBaseUrl } from "../config.ts";
import type { GateFamily } from "../alert-gate.ts";
import type { SendFn } from "../push/send.ts";
import { isTaskAlertsSendEnabled } from "../task-alerts.ts";
import { runAsSystem, runAsUser } from "./db.ts";
import { getVapid } from "./push.ts";
import { runTaskAlerts } from "./task-alerts-core.ts";

// TTL 1h: an alert that can't be delivered within the hour is stale.
const sendOne: SendFn = (t, body, vapid) => webpush.sendNotification(
  { endpoint: t.endpoint, keys: { p256dh: t.p256dh, auth: t.auth } }, body,
  { vapidDetails: vapid, TTL: 60 * 60, urgency: "high", timeout: 10_000 },
);

export const runTaskAlertsNow = (now: Date, woken: GateFamily[] = []) => runTaskAlerts(now, {
  vapid: getVapid(), sendEnabled: isTaskAlertsSendEnabled(), origin: authBaseUrl(), runAsSystem, runAs: runAsUser, sendOne,
  log: (m) => console.error(m),
}, woken);
