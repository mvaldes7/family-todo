import { redirect } from "next/navigation";
import { listMembers } from "@/lib/family";
import { getAppState } from "@/lib/server/app-state";
import { withFamily, withSessionUser } from "@/lib/server/data";
import { vapidPublicKey } from "@/lib/server/push";
import { Notice } from "../notice";
import { InviteButton } from "./invite-button";
import { PushToggle } from "./push-toggle";
import { SummaryToggle } from "./summary-toggle";
import { getSummaryPrefs } from "@/lib/data/daily-summary";
import { getTaskAlertsEnabled } from "@/lib/data/task-alerts";
import { TaskAlertsToggle } from "./alerts-toggle";
import { SignOutButton } from "./sign-out-button";
import { ProfileForm, RemoveMember, RenameFamilyForm } from "./manage";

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
  const me = s.membership;
  const isOwner = me.role === "owner";
  const pushKey = vapidPublicKey();
  // Tolerates a DB without migration 0010 yet (columns missing): the toggle just stays hidden.
  const summary = pushKey ? await withFamily(getSummaryPrefs).catch(() => null) : null;
  // Same for migration 0011 (task alerts).
  const alertsOn = pushKey ? await withFamily(getTaskAlertsEnabled).catch(() => null) : null;
  return (
    <>
      <header className="hdr"><h1>{me.familyName}</h1><p className="sub">{members.length} member{members.length === 1 ? "" : "s"}</p></header>
      <section className="grp">
        {members.map((m) => (
          <div key={m.userId} className="t member-row">
            <span className="av" style={{ background: m.color }}>{m.displayName.slice(0, 1).toUpperCase()}</span>
            <span className="tx">{m.displayName}{m.userId === s.user.id ? <span className="muted"> (you)</span> : null}</span>
            <span className="r">{m.role}</span>
            {isOwner && m.userId !== s.user.id && m.role !== "owner" ? <RemoveMember userId={m.userId} name={m.displayName} /> : null}
          </div>
        ))}
      </section>
      <p className="sec">You</p>
      <section className="grp"><ProfileForm displayName={me.displayName} color={me.color} /></section>
      {pushKey ? <section className="grp"><PushToggle publicKey={pushKey} /></section> : null}
      {summary ? <section className="grp"><SummaryToggle enabled={summary.enabled} timeZone={summary.timeZone} /></section> : null}
      {alertsOn !== null ? <section className="grp"><TaskAlertsToggle enabled={alertsOn} /></section> : null}
      {isOwner ? (
        <>
          <p className="sec">Family</p>
          <section className="grp"><RenameFamilyForm name={me.familyName} /></section>
          <section className="grp"><InviteButton /></section>
        </>
      ) : null}
      <div className="detail-actions"><SignOutButton /></div>
    </>
  );
}
