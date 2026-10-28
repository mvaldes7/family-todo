import type React from "react";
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
import Link from "next/link";
import { countsLine, headerStats, ringArc, RING, safeTimeZone, todayView } from "@/lib/today-sections";

export const dynamic = "force-dynamic";

export default async function TodayPage() {
  const s = await getAppState();
  const blocked = gate(s, "Today", "Your family's tasks for today", "/");
  if (blocked || s.kind !== "ready") return blocked;
  const tz = safeTimeZone(s.membership.timezone);
  const { lists, tasks, members } = await withFamily(async (scope) => ({
    lists: await getLists(scope), tasks: await getTasks(scope), members: await listMembers(scope.tx),
  }));
  const now = new Date();
  const v = todayView(tasks, now, tz);
  const groups = groupByAssignee(v.due, members);
  const colorOf = new Map(members.map((m) => [m.userId, m.color]));
  const nothingDue = v.overdue + v.dueToday === 0;
  const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: tz, ...o }).format(now);
  const weekday = fmt({ weekday: "long" }), monthDay = fmt({ month: "short", day: "numeric" });
  const h = headerStats(v);
  const myColor = colorOf.get(s.user.id) ?? "var(--accent)";
  return (
    <>
      <header className="hdr hx" style={{ "--me": myColor } as React.CSSProperties}>
        <AvatarRing pct={h.pct} />
        <p className="date"><b>{weekday}</b> · {monthDay}</p>
        <h1>Today</h1>
        <p className="sr-only">{countsLine(v)}</p>
        <div className="hx-stats" aria-hidden>
          <span className="st st-over"><b>{h.overdue}</b>overdue</span>
          <span className="st"><b>{h.todo}</b>to do</span>
          <span className="st st-done"><b>{h.done}</b>done</span>
          <span className="st-frac">{h.done}/{h.total}</span>
        </div>
        {h.total ? (
          <div className="hx-bar" role="progressbar" aria-label="Done today" aria-valuemin={0} aria-valuemax={h.total} aria-valuenow={h.done} aria-valuetext={`${h.done} of ${h.total} done`}>
            {h.segments.map((g, i) => <span key={i} className={`pseg ${g.kind}`} style={{ flexGrow: g.weight }} />)}
          </div>
        ) : null}
      </header>
      {nothingDue ? (
        <section className="grp today-empty">
          <p className="empty">Nothing due today</p>
          {v.peek.length ? (
            <div className="peek" role="region" aria-label="Tomorrow">
              <h2 className="sec">Tomorrow{v.tomorrowCount > v.peek.length ? <span className="sec-range"> · {v.peek.length} of {v.tomorrowCount}</span> : null}</h2>
              {v.peek.map((t) => <TaskRow key={t.id} {...rowProps(t, tz, t.assigneeId ? colorOf.get(t.assigneeId) ?? null : null, now)} />)}
              {v.tomorrowCount > v.peek.length ? <Link className="peek-more" href="/my-tasks?who=everyone&range=all">See all in My Tasks</Link> : null}
            </div>
          ) : null}
        </section>
      ) : null}
      {groups.map((g) => (
        <section key={g.key} className="grp">
          <div className="gh">
            <span className={g.color ? "av" : "av both"} style={g.color ? { background: g.color } : undefined} aria-hidden>{g.color ? initial(g.label) : ""}</span>
            {g.label}
            <span className="c">{g.left} left</span>
          </div>
          {g.tasks.map((t) => <TaskRow key={t.id} {...rowProps(t, tz, g.color, now)} />)}
        </section>
      ))}
      <AddTask
        lists={lists.map((l) => ({ id: l.id, label: `${l.emoji} ${l.name}` }))}
        members={members.map((m) => ({ id: m.userId, label: m.displayName, color: m.color }))}
        me={s.user.id}
      />
    </>
  );
}

/** Thin progress ring drawn concentric with the header avatar (.me-link box). Decorative: progress is announced by the progressbar. */
function AvatarRing({ pct }: { pct: number }) {
  const arc = ringArc(pct), c = RING.size / 2;
  return (
    <svg className="hx-ring" width={RING.size} height={RING.size} viewBox={`0 0 ${RING.size} ${RING.size}`} aria-hidden focusable="false">
      <circle cx={c} cy={c} r={RING.r} fill="none" stroke="#e4e2ec" strokeWidth={RING.stroke} />
      {arc && <circle className="hx-arc" cx={c} cy={c} r={RING.r} fill="none" stroke="var(--me, var(--accent))" strokeWidth={RING.stroke} strokeLinecap="round" pathLength={100} strokeDasharray={arc.dasharray} transform={`rotate(-90 ${c} ${c})`} />}
    </svg>
  );
}
