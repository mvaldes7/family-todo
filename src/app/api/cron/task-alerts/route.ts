// Scheduler target. Never log authorization or task/subscription identifiers.
import { isCronAuthorized } from "@/lib/daily-summary";
import { isTaskAlertsSendEnabled } from "@/lib/task-alerts";
import { runTaskAlertsNow } from "@/lib/server/task-alerts";
import { handleTaskAlerts } from "@/lib/server/task-alerts-handler";

export const dynamic = "force-dynamic";

const handle = (req: Request) => handleTaskAlerts(req, {
  authorized: isCronAuthorized, enabled: isTaskAlertsSendEnabled, run: runTaskAlertsNow,
  log: (line) => console.log(line),
});

export const GET = handle;
export const POST = handle;
