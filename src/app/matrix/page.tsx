import { getAppState } from "@/lib/server/app-state";
import { withFamily } from "@/lib/server/data";
import { getLists } from "@/lib/data/lists";
import { getOpenTasks } from "@/lib/data/tasks";
import { listMembers } from "@/lib/family";
import { byDueAsc, pickPerson, placeTasks, QUADRANTS } from "@/lib/matrix";
import { shortDay } from "@/lib/my-tasks";
import { safeTimeZone } from "@/lib/today-sections";
import { AddTask } from "../add-task";
import { gate } from "../gate";
import { PersonChip } from "./person-chip";
import { QuadrantList } from "./quadrant-list";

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
      <header className="hdr mxh">
        <div><h1>Priorities</h1><p className="sub"><b>{total}</b> open · <b>{q.do.length}</b> do first</p></div>
        <PersonChip people={members} who={who} />
      </header>
      <div className="mx">
        {QUADRANTS.map((x) => (
          <section key={x.key} className={`mx-q mx-${x.key}`} aria-label={`${x.n}. ${x.label}`}>
            <h2 className="mx-h"><span className="mx-n" aria-hidden>{x.n}</span><span className="mx-l">{x.label}</span> <span className="mx-c">{q[x.key].length}</span></h2>
            <p className="mx-hint">{x.hint}</p>
            <QuadrantList tiles={byDueAsc(q[x.key]).map((t) => {
              const when = t.dueAt ? shortDay(t.dueAt, now, tz, false) : null;
              return {
                id: t.id, title: t.title, href: `/tasks/${t.id}?from=${from}`, urgent: Boolean(when?.urgent),
                meta: [when?.text, t.assigneeId ? null : "Together"].filter(Boolean).join(" · ") || t.listName,
                bar: t.color ?? (t.assigneeId ? color.get(t.assigneeId) ?? null : null),
              };
            })} />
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
