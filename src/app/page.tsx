import { redirect } from "next/navigation";
import { getAppState } from "@/lib/server/app-state";
import { Notice } from "./notice";
import { Placeholder } from "./placeholder";

export const dynamic = "force-dynamic";

export default async function TodayPage() {
  const s = await getAppState();
  if (s.kind === "signed-out") redirect("/sign-in");
  if (s.kind === "no-family") redirect("/onboarding");
  if (s.kind === "not-configured") {
    return (
      <>
        <Placeholder title="Today" sub="Your family's tasks for today" />
        <Notice title="Sign-in not configured yet">The app is installed; sign-in turns on once its keys are added.</Notice>
      </>
    );
  }
  if (s.kind === "db-unavailable") return <Notice title="Database not ready">Try again in a few minutes.</Notice>;
  return <Placeholder title="Today" sub={`Hi ${s.membership.displayName} · ${s.membership.familyName}`} />;
}
