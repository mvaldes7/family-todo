// Vercel Cron target (see vercel.json). Auth: Authorization: Bearer $CRON_SECRET. Sends only when DAILY_SUMMARY_SEND=1.
import { isCronAuthorized, isSummarySendEnabled } from "@/lib/daily-summary";
import { runDailySummaryNow } from "@/lib/server/daily-summary";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!isCronAuthorized(req.headers.get("authorization"))) return new Response("Unauthorized", { status: 401 });
  if (!isSummarySendEnabled()) return Response.json({ status: "disabled" });
  try {
    return Response.json(await runDailySummaryNow(new Date()));
  } catch (e) {
    console.error(`daily-summary: run failed (${e instanceof Error ? e.name : "error"})`);
    return Response.json({ status: "error" }, { status: 500 });
  }
}
