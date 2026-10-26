import { getAppState } from "@/lib/server/app-state";
import { gate } from "../gate";
import { Placeholder } from "../placeholder";

export const dynamic = "force-dynamic";

export default async function ActivityPage() {
  const s = await getAppState();
  const blocked = gate(s, "Activity", "What's happening", "/activity");
  if (blocked || s.kind !== "ready") return blocked;
  return <Placeholder title="Activity" sub="What's happening" />;
}
