import { checklistLabel } from "@/lib/checklist";
import Link from "next/link";
import { getAppState } from "@/lib/server/app-state";
import { withFamily } from "@/lib/server/data";
import { getLists } from "@/lib/data/lists";
import { getDoneTasks, getOpenTasks, type Task } from "@/lib/data/tasks";
import { listMembers } from "@/lib/family";
import { initial } from "@/lib/format";
import { bucket, EVERYONE, forPerson, parseRange, RANGES, shortDay, type Range } from "@/lib/my-tasks";
import { AddTask } from "../add-task";
import { gate } from "../gate";
import { TaskRow } from "../task-row";
import { SearchItem, SearchScope, SearchSection } from "./search";
import { safeTimeZone, sectionize, todoLine } from "@/lib/today-sections";

export const dynamic = "force-dynamic";

type SP = Promise<{ who?: string; range?: string }>;

export default async function MyTasksPage({ searchParams }: { searchParams: SP }) {
  const s = await getAppState();
  const sp = await searchParams;
  const q = new URLSearchParams(Object.entries(sp).filter(([k, v]) => (k === "who" || k === "range") && typeof v === "string") as [string, string][]).toString();
  const blocked = gate(s, "My Tasks", "Each person's tasks, plus Together", q ? `/my-tasks?${q}` : "/my-tasks");
  if (blocked || s.kind !== "ready") return blocked;
  const tz = safeTimeZone(s.membership.timezone);
  const { open, done, members, lists } = await withFamily(async (scope) => ({
    open: await getOpenTasks(scope), done: await getDoneTasks(scope), members: await listMembers(scope.tx), lists: await getLists(scope),
  }));
  const who = sp.who === EVERYONE || members.some((m) => m.userId === sp.who) ? sp.who! : s.user.id;
  const range = parseRange(sp.range);
  const now = new Date();
  const b = bucket(forPerson([...open, ...done], who), range, now, tz);
  const sections = sectionize(b.todo, now, tz);
  const color = new Map(members.map((m) => [m.userId, m.color]));
  const href = (w: string, r: Range) => `/my-tasks?who=${encodeURIComponent(w)}&range=${r}`;
  const row = (t: Task) => {
    const when = t.completedAt ? shortDay(t.completedAt, now, tz, false) : t.dueAt ? shortDay(t.dueAt, now, tz, true) : null;
    const meta = t.completedAt ? when!.text : [when?.text, t.repeat ? "↻" : null, checklistLabel(t.checklistDone, t.checklistTotal), t.listName].filter(Boolean).join(" · ");
    return (
      <SearchItem key={t.id} title={t.title} notes={t.notes}><TaskRow id={t.id} title={t.title} meta={meta} overdue={Boolean(when?.urgent)} done={Boolean(t.completedAt)}
        ring={t.color ?? (t.assigneeId ? color.get(t.assigneeId) ?? null : null)} important={t.important} /></SearchItem>
    );
  };
  return (
    <>
      <header className="hdr"><h1>My Tasks</h1><p className="sub">{todoLine(b.todo, now, tz)}{b.done.length ? ` · ${b.done.length} done` : ""}</p></header>
      <nav className="seg" aria-label="Person">
        {members.map((m) => (
          <Link key={m.userId} href={href(m.userId, range)} className={who === m.userId ? "on" : undefined} aria-current={who === m.userId ? "page" : undefined}>
            <span className="av" style={{ background: m.color }} aria-hidden>{initial(m.displayName)}</span><span className="nm">{m.displayName}</span>
          </Link>
        ))}
        <Link href={href(EVERYONE, range)} className={who === EVERYONE ? "on" : undefined} aria-current={who === EVERYONE ? "page" : undefined}>Everyone</Link>
      </nav>
      <nav className="chips" aria-label="Range">
        {RANGES.map((r) => (
          <Link key={r.key} href={href(who, r.key)} className={range === r.key ? "chip on" : "chip"} aria-current={range === r.key ? "page" : undefined}>{r.label}</Link>
        ))}
      </nav>
      <SearchScope>
      {sections.length ? sections.map((sec) => (
        <SearchSection key={sec.key} className={`day-sec day-${sec.key}`} label={sec.label} items={sec.tasks}
          head={(n) => <h2 className="sec">{sec.label} · {n}{sec.range ? <span className="sec-range"> · {sec.range}</span> : null}</h2>}>
          {sec.tasks.map(row)}
        </SearchSection>
      )) : (
        <section className="grp"><p className="empty">Nothing due{range === "all" ? "" : range === "today" ? " today" : " this week"}.</p></section>
      )}
      <SearchSection items={b.done} head={(n) => <p className="sec">Done · {n}</p>} empty={<p className="empty">Nothing done yet.</p>}>
        {b.done.map(row)}
      </SearchSection>
      </SearchScope>
      <AddTask
        lists={lists.map((l) => ({ id: l.id, label: `${l.emoji} ${l.name}` }))}
        members={members.map((m) => ({ id: m.userId, label: m.displayName, color: m.color }))}
        me={s.user.id}
      />
    </>
  );
}
