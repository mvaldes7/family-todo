import Link from "next/link";
import { getAppState } from "@/lib/server/app-state";
import { withFamily } from "@/lib/server/data";
import { getActivity } from "@/lib/data/activity";
import { listMembers } from "@/lib/family";
import { initial } from "@/lib/format";
import { ACTIVITY_ICONS, dayLabel, describeEvent, timeLabel } from "@/lib/activity-text";
import { gate } from "../gate";

export const dynamic = "force-dynamic";

export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ before?: string }> }) {
  const s = await getAppState();
  const { before } = await searchParams;
  const blocked = gate(s, "Activity", "What's happening", before ? `/activity?before=${encodeURIComponent(before)}` : "/activity");
  if (blocked || s.kind !== "ready") return blocked;
  const tz = s.membership.timezone;
  const { page, members } = await withFamily(async (scope) => ({ page: await getActivity(scope, before), members: await listMembers(scope.tx) }));
  const names = new Map(members.map((m) => [m.userId, m.displayName]));
  const colors = new Map(members.map((m) => [m.userId, m.color]));
  const now = new Date();
  const days: { label: string; events: typeof page.events }[] = [];
  for (const e of page.events) {
    const label = dayLabel(e.createdAt, now, tz);
    if (days.at(-1)?.label !== label) days.push({ label, events: [] });
    days.at(-1)!.events.push(e);
  }
  return (
    <>
      <header className="hdr">
        <h1>Activity</h1>
        <p className="sub">What’s happening in your family</p>
      </header>
      {before ? <nav className="back"><Link href="/activity">‹ Newest</Link></nav> : null}
      {days.length === 0 ? <section className="grp"><p className="empty">{before ? "No older activity." : "Nothing yet. Add or complete a task and it shows up here."}</p></section> : null}
      {days.map((d) => (
        <section key={d.label} className="grp">
          <p className="sec">{d.label}</p>
          <ul className="card feed">
            {d.events.map((e) => {
              const actor = names.get(e.actorId) ?? "A former member";
              const text = describeEvent(e, names);
              return (
                <li key={e.id} className="ev">
                  <span className="av sm" style={colors.get(e.actorId) ? { background: colors.get(e.actorId) } : undefined} aria-hidden>{initial(actor)}</span>
                  <div className="ev-body">
                    <p>
                      <b>{actor}</b>{" "}
                      {e.taskExists && e.taskId ? <Link href={`/tasks/${e.taskId}?from=/activity`}>{text}</Link> : text}
                    </p>
                    <span className="muted"><span aria-hidden>{ACTIVITY_ICONS[e.type]} </span><time dateTime={e.createdAt.toISOString()}>{timeLabel(e.createdAt, tz)}</time></span>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {page.next ? (
        <div className="detail-actions"><Link className="btn sm" href={`/activity?before=${encodeURIComponent(page.next)}`}>Older activity</Link></div>
      ) : null}
    </>
  );
}
