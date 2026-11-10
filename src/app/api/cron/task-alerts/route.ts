// Task alerts scheduler target, called every 5 min by .github/workflows/task-alerts.yml (Vercel Hobby cron is daily
// only). Auth: Authorization: Bearer $CRON_SECRET. Sends only when TASK_ALERTS_SEND=1.
import { isCronAuthorized } from "@/lib/daily-summary";
import { isTaskAlertsSendEnabled } from "@/lib/task-alerts";
import { runTaskAlertsNow } from "@/lib/server/task-alerts";

export const dynamic = "force-dynamic";

async function handle(req: Request) {
  if (!isCronAuthorized(req.headers.get("authorization"))) return new Response("Unauthorized", { status: 401 });
  if (!isTaskAlertsSendEnabled()) return Response.json({ status: "disabled" });
  try {
    return Response.json(await runTaskAlertsNow(new Date()));
  } catch (e) {
    console.error(`task-alerts: run failed (${e instanceof Error ? e.name : "error"})`);
    return Response.json({ status: "error" }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
