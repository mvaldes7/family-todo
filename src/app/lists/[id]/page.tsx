import Link from "next/link";
import { notFound } from "next/navigation";
import { getAppState } from "@/lib/server/app-state";
import { withFamily } from "@/lib/server/data";
import { getList, getLists } from "@/lib/data/lists";
import { getTasks } from "@/lib/data/tasks";
import { listMembers } from "@/lib/family";
import { AddTask } from "../../add-task";
import { gate } from "../../gate";
import { TaskRow } from "../../task-row";
import { rowProps } from "../../task-view";

export const dynamic = "force-dynamic";

export default async function ListPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await getAppState();
  const blocked = gate(s, "List", "", `/lists/${encodeURIComponent(id)}`);
  if (blocked || s.kind !== "ready") return blocked;
  const data = await withFamily(async (scope) => {
    const list = await getList(scope, id);
    if (!list) return null;
    return { list, lists: await getLists(scope), tasks: await getTasks(scope, { listId: list.id }), members: await listMembers(scope.tx) };
  });
  if (!data) notFound();
  const color = new Map(data.members.map((m) => [m.userId, m.color]));
  const now = new Date();
  return (
    <>
      <nav className="back"><Link href="/lists">‹ Lists</Link></nav>
      <header className="hdr">
        <h1>{data.list.emoji} {data.list.name}</h1>
        <p className="sub">{data.list.open} left · {data.list.done} done</p>
      </header>
      <section className="grp">
        {data.tasks.length === 0 ? <p className="empty">No tasks yet. Tap + to add one.</p> : null}
        {data.tasks.map((t) => (
          <TaskRow key={t.id} {...rowProps(t, s.membership.timezone, t.assigneeId ? color.get(t.assigneeId) ?? null : null, now, false)} />
        ))}
      </section>
      <AddTask
        lists={data.lists.map((l) => ({ id: l.id, label: `${l.emoji} ${l.name}` }))}
        members={data.members.map((m) => ({ id: m.userId, label: m.displayName, color: m.color }))}
        me={s.user.id}
        defaultListId={data.list.id}
      />
    </>
  );
}
