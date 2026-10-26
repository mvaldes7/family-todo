import { getAppState } from "@/lib/server/app-state";
import { gate } from "../gate";
import { Placeholder } from "../placeholder";

export const dynamic = "force-dynamic";

export default async function PrioritiesPage() {
  const s = await getAppState();
  const blocked = gate(s, "Priorities", "Eisenhower matrix", "/matrix");
  if (blocked || s.kind !== "ready") return blocked;
  return <Placeholder title="Priorities" sub="Eisenhower matrix" />;
}
