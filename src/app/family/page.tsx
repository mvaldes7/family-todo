import { redirect } from "next/navigation";
import { listMembers } from "@/lib/family";
import { getAppState } from "@/lib/server/app-state";
import { withSessionUser } from "@/lib/server/data";
import { Notice } from "../notice";
import { InviteButton } from "./invite-button";
import { SignOutButton } from "./sign-out-button";

export const dynamic = "force-dynamic";

export default async function FamilyPage() {
  const s = await getAppState();
  if (s.kind === "signed-out") redirect("/sign-in?next=/family");
  if (s.kind === "no-family") redirect("/onboarding");
  if (s.kind !== "ready") {
    return (
      <>
        <header className="hdr"><h1>Family</h1></header>
        <Notice title={s.kind === "not-configured" ? "Sign-in not configured yet" : "Database not ready"}>Members and invites will show here.</Notice>
        {s.kind === "not-configured" ? null : <div className="detail-actions"><SignOutButton /></div>}
      </>
    );
  }
  const members = await withSessionUser(listMembers);
  return (
    <>
      <header className="hdr"><h1>{s.membership.familyName}</h1><p className="sub">{members.length} member{members.length === 1 ? "" : "s"}</p></header>
      <section className="grp">
        {members.map((m) => (
          <div key={m.userId} className="t">
            <span className="av" style={{ background: m.color }}>{m.displayName.slice(0, 1).toUpperCase()}</span>
            {m.displayName}
            <span className="r">{m.role}</span>
          </div>
        ))}
      </section>
      {s.membership.role === "owner" && <section className="grp"><InviteButton /></section>}
      <div className="detail-actions"><SignOutButton /></div>
    </>
  );
}
