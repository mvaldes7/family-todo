import { redirect } from "next/navigation";
import { getAppState } from "@/lib/server/app-state";
import { Notice } from "../notice";
import { OnboardingForm } from "./form";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const s = await getAppState();
  if (s.kind === "signed-out") redirect("/sign-in?next=/onboarding");
  if (s.kind === "ready") redirect("/");
  return (
    <>
      <header className="hdr"><h1>Welcome</h1><p className="sub">Set up your family</p></header>
      {s.kind === "not-configured" && <Notice title="Sign-in not configured yet">Come back once sign-in is turned on.</Notice>}
      {s.kind === "db-unavailable" && <Notice title="Database not ready">Try again in a few minutes.</Notice>}
      {s.kind === "no-family" && <OnboardingForm defaultName={s.user.name.split(" ")[0] || "Mike"} />}
    </>
  );
}
