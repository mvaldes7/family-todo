import Link from "next/link";
import { notFound } from "next/navigation";
import { getAppState } from "@/lib/server/app-state";
import { withFamily } from "@/lib/server/data";
import { getList, getLists } from "@/lib/data/lists";
import { getListDoneHistory, getTasks } from "@/lib/data/tasks";
import { listMembers } from "@/lib/family";
import { AddTask } from "../../add-task";
import { gate } from "../../gate";
import { TaskRow } from "../../task-row";
import { doneRowProps, rowProps } from "../../task-view";
import { ListDoneSection } from "./done-section";

export const dynamic = "force-dynamic";

export default async function ListPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await getAppState();
  const blocked = gate(s, "List", "", `/lists/${encodeURIComponent(id)}`);
  if (blocked || s.kind !== "ready") return blocked;
  const data = await withFamily(async (scope) => {
    const list = await getList(scope, id);
    if (!list) return null;
    const [lists, tasks, members, history] = await Promise.all([
      getLists(scope),
      getTasks(scope, { listId: list.id }),
      listMembers(scope.tx),
      getListDoneHistory(scope, { listId: list.id }),
    ]);
    return { list, lists, tasks, members, history };
  });
  if (!data) notFound();
  const color = new Map(data.members.map((m) => [m.userId, m.color]));
  const now = new Date();
  const ring = (t: (typeof data.tasks)[number]) => t.assigneeId ? color.get(t.assigneeId) ?? null : null;
  return (
    <>
      <nav className="back"><Link href="/lists">‹ Lists</Link></nav>
      <header className="hdr">
        <h1>{data.list.emoji} {data.list.name}</h1>
        <p className="sub">{data.list.open} left · {data.list.done} done</p>
      </header>
      <section className="grp">
        {data.tasks.length === 0 && data.history.total === 0 ? <p className="empty">No tasks yet. Tap + to add one.</p> : null}
        {data.tasks.length === 0 && data.history.total > 0 ? <p className="empty">No open tasks.</p> : null}
        {data.tasks.map((t) => (
          <TaskRow key={t.id} {...rowProps(t, s.membership.timezone, ring(t), now, false)} />
        ))}
      </section>
      <ListDoneSection
        listId={data.list.id}
        total={data.history.total}
        initial={data.history.tasks.map((t) => doneRowProps(t, s.membership.timezone, ring(t), now))}
        next={data.history.next}
      />
      <AddTask
        lists={data.lists.map((l) => ({ id: l.id, label: `${l.emoji} ${l.name}` }))}
        members={data.members.map((m) => ({ id: m.userId, label: m.displayName, color: m.color }))}
        me={s.user.id}
        defaultListId={data.list.id}
      />
    </>
  );
}
