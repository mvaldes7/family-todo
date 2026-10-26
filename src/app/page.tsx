import { getAppState } from "@/lib/server/app-state";
import { withFamily } from "@/lib/server/data";
import { getLists } from "@/lib/data/lists";
import { getTasks, groupByAssignee } from "@/lib/data/tasks";
import { listMembers } from "@/lib/family";
import { initial } from "@/lib/format";
import { AddTask } from "./add-task";
import { gate } from "./gate";
import { TaskRow } from "./task-row";
import { rowProps } from "./task-view";

export const dynamic = "force-dynamic";

export default async function TodayPage() {
  const s = await getAppState();
  const blocked = gate(s, "Today", "Your family's tasks for today", "/");
  if (blocked || s.kind !== "ready") return blocked;
  const tz = s.membership.timezone;
  const { lists, tasks, members } = await withFamily(async (scope) => ({
    lists: await getLists(scope), tasks: await getTasks(scope), members: await listMembers(scope.tx),
  }));
  const groups = groupByAssignee(tasks, members);
  const done = tasks.filter((t) => t.completedAt).length;
  const now = new Date();
  const date = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long", month: "short", day: "numeric" }).format(now);
  return (
    <>
      <header className="hdr">
        <p className="date">{date}</p>
        <h1>Today</h1>
        <p className="sub">{tasks.length} tasks · {done} done</p>
      </header>
      {groups.length === 0 ? (
        <section className="grp"><p className="empty">Nothing to do yet. Tap + to add a task.</p></section>
      ) : (
        groups.map((g) => (
          <section key={g.key} className="grp">
            <div className="gh">
              <span className={g.color ? "av" : "av both"} style={g.color ? { background: g.color } : undefined} aria-hidden>{g.color ? initial(g.label) : ""}</span>
              {g.label}
              <span className="c">{g.left} left</span>
            </div>
            {g.tasks.map((t) => <TaskRow key={t.id} {...rowProps(t, tz, g.color, now)} />)}
          </section>
        ))
      )}
      <AddTask
        lists={lists.map((l) => ({ id: l.id, label: `${l.emoji} ${l.name}` }))}
        members={members.map((m) => ({ id: m.userId, label: m.displayName, color: m.color }))}
        me={s.user.id}
      />
    </>
  );
}
