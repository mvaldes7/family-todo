import { redirect } from "next/navigation";
import type { AppState } from "@/lib/server/app-state";
import { signInHref } from "@/lib/validate";
import { Notice } from "./notice";
import { Placeholder } from "./placeholder";

/** Shared handling of non-ready states for family pages. Returns null when ready. here = this page's path (kept as ?next=). */
export function gate(s: AppState, title: string, sub: string, here: string) {
  if (s.kind === "signed-out") redirect(signInHref(here));
  if (s.kind === "no-family") redirect("/onboarding");
  if (s.kind === "not-configured") {
    return (
      <>
        <Placeholder title={title} sub={sub} />
        <Notice title="Sign-in not configured yet">The app is installed; sign-in turns on once its keys are added.</Notice>
      </>
    );
  }
  if (s.kind === "db-unavailable") return <Notice title="Database not ready">Try again in a few minutes.</Notice>;
  return null;
}
