import { redirect } from "next/navigation";
import { getAppState } from "@/lib/server/app-state";
import { isPlausibleToken } from "@/lib/validate";
import { Notice } from "../../notice";
import { AcceptForm } from "./form";

export const dynamic = "force-dynamic";
export const metadata = { referrer: "no-referrer" };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const s = await getAppState();
  if (s.kind === "signed-out") redirect(`/sign-in?next=${encodeURIComponent(`/invite/${token}`)}`);
  return (
    <>
      <header className="hdr"><h1>You&apos;re invited</h1><p className="sub">Join the family to-do list</p></header>
      {s.kind === "not-configured" && <Notice title="Sign-in not configured yet">Come back once sign-in is turned on.</Notice>}
      {s.kind === "db-unavailable" && <Notice title="Database not ready">Try again in a few minutes.</Notice>}
      {s.kind === "ready" && <Notice title="Already in a family">You&apos;re already a member of {s.membership.familyName}.</Notice>}
      {s.kind === "no-family" &&
        (isPlausibleToken(token) ? (
          <AcceptForm token={token} defaultName={s.user.name.split(" ")[0] || "Emma"} />
        ) : (
          <Notice title="Invite not valid">This invite link is invalid, used, or expired.</Notice>
        ))}
    </>
  );
}
