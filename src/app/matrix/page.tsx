import Link from "next/link";
import { getAppState } from "@/lib/server/app-state";
import { withFamily } from "@/lib/server/data";
import { getLists } from "@/lib/data/lists";
import { getOpenTasks } from "@/lib/data/tasks";
import { listMembers } from "@/lib/family";
import { initial } from "@/lib/format";
import { pickPerson, placeTasks, QUADRANTS } from "@/lib/matrix";
import { shortDay } from "@/lib/my-tasks";
import { safeTimeZone } from "@/lib/today-sections";
import { AddTask } from "../add-task";
import { gate } from "../gate";

export const dynamic = "force-dynamic";

export default async function PrioritiesPage({ searchParams }: { searchParams: Promise<{ who?: string }> }) {
  const s = await getAppState();
  const sp = await searchParams;
  const blocked = gate(s, "Priorities", "Eisenhower matrix", typeof sp.who === "string" ? `/matrix?who=${encodeURIComponent(sp.who)}` : "/matrix");
  if (blocked || s.kind !== "ready") return blocked;
  const tz = safeTimeZone(s.membership.timezone);
  const { open, members, lists } = await withFamily(async (scope) => ({
    open: await getOpenTasks(scope), members: await listMembers(scope.tx), lists: await getLists(scope),
  }));
  const who = pickPerson(sp.who, members.map((m) => m.userId), s.user.id);
  const q = placeTasks(open, who);
  const total = QUADRANTS.reduce((n, x) => n + q[x.key].length, 0);
  const color = new Map(members.map((m) => [m.userId, m.color]));
  const now = new Date();
  const from = encodeURIComponent(`/matrix?who=${who}`);
  return (
    <>
      <header className="hdr"><h1>Priorities</h1><p className="sub">{total} open · {q.do.length} do first</p></header>
      <nav className="seg" aria-label="Person">
        {members.map((m) => (
          <Link key={m.userId} href={`/matrix?who=${encodeURIComponent(m.userId)}`} className={who === m.userId ? "on" : undefined} aria-current={who === m.userId ? "page" : undefined}>
            <span className="av" style={{ background: m.color }} aria-hidden>{initial(m.displayName)}</span><span className="nm">{m.displayName}</span>
          </Link>
        ))}
      </nav>
      <div className="mx">
        {QUADRANTS.map((x) => (
          <section key={x.key} className={`mx-q mx-${x.key}`} aria-label={`${x.n}. ${x.label}`}>
            <h2 className="mx-h"><span className="mx-n">{x.n}</span>{x.label} <span className="mx-c">{q[x.key].length}</span></h2>
            <p className="mx-hint">{x.hint}</p>
            {q[x.key].length ? (
              <ul className="mx-list">
                {q[x.key].map((t) => {
                  const when = t.dueAt ? shortDay(t.dueAt, now, tz, false) : null;
                  const ring = t.color ?? (t.assigneeId ? color.get(t.assigneeId) ?? null : null);
                  return (
                    <li key={t.id}>
                      <Link className="mx-tile" href={`/tasks/${t.id}?from=${from}`} style={ring ? { borderLeftColor: ring } : undefined}>
                        <span className="mx-t">{t.title}</span>
                        <span className={when?.urgent ? "mx-m due" : "mx-m"}>{[when?.text, t.assigneeId ? null : "Together"].filter(Boolean).join(" · ") || t.listName}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="mx-empty">Nothing here</p>}
          </section>
        ))}
      </div>
      <AddTask
        lists={lists.map((l) => ({ id: l.id, label: `${l.emoji} ${l.name}` }))}
        members={members.map((m) => ({ id: m.userId, label: m.displayName, color: m.color }))}
        me={s.user.id}
      />
    </>
  );
}
