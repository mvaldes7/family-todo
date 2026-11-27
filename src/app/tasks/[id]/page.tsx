import type React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getAppState } from "@/lib/server/app-state";
import { withFamily } from "@/lib/server/data";
import { getLists } from "@/lib/data/lists";
import { getTask } from "@/lib/data/tasks";
import { listMembers } from "@/lib/family";
import { repeatPreset } from "@/lib/recurrence";
import { resolveColor, toLocalInputs } from "@/lib/task-color";
import { safeNext } from "@/lib/validate";
import { gate } from "../../gate";
import { TaskDetail } from "./task-detail";
import { TaskExtras } from "./task-extras";
import { SaveToast } from "../../save-toast";
import { getChecklist, getComments } from "@/lib/data/task-extras";
import { commentTime } from "@/lib/checklist";
import { initial } from "@/lib/format";

export const dynamic = "force-dynamic";

const BACK_LABELS: Record<string, string> = { "/": "Today", "/my-tasks": "My Tasks", "/lists": "Lists", "/matrix": "Matrix" };

export default async function TaskPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string }> }) {
  const { id } = await params;
  const rawFrom = (await searchParams).from;
  const from = safeNext(rawFrom);
  const s = await getAppState();
  const blocked = gate(s, "Task", "", `/tasks/${encodeURIComponent(id)}${typeof rawFrom === "string" && safeNext(rawFrom, "") ? `?from=${encodeURIComponent(rawFrom)}` : ""}`);
  if (blocked || s.kind !== "ready") return blocked;
  const data = await withFamily(async (scope) => {
    const task = await getTask(scope, id);
    return task ? {
      task, lists: await getLists(scope), members: await listMembers(scope.tx),
      items: await getChecklist(scope, task.id), comments: await getComments(scope, task.id),
    } : null;
  });
  if (!data) notFound();
  const { task, lists, members, items, comments } = data;
  const colors = new Map(members.map((m) => [m.userId, m.color]));
  const due = toLocalInputs(task.dueAt, s.membership.timezone);
  const path = from.split("?")[0];
  const backLabel = BACK_LABELS[path] ?? (path.startsWith("/lists/") ? `${task.listEmoji} ${task.listName}` : "Back");
  const owner = resolveColor(task.color, task.assigneeId, colors);
  return (
    <div className={owner ? "task-page own" : "task-page own own-b"} style={owner ? ({ "--c": owner } as React.CSSProperties) : undefined}>
      <SaveToast />
      <TaskDetail
        from={from}
        back={<nav className="back back-pill"><Link href={from}><span className="back-chev" aria-hidden="true">‹</span><span className="back-l">{backLabel}</span></Link></nav>}
        task={{
          id: task.id, title: task.title, notes: task.notes ?? "", listId: task.listId, assigneeId: task.assigneeId,
          color: task.color, important: task.important, urgent: task.isUrgent, done: Boolean(task.completedAt), dueDate: due.date, dueTime: due.time,
          alert: task.alert, alert2: task.alert2,
          repeat: repeatPreset(task.repeat), repeatEvery: task.repeat?.every ?? 2,
          repeatUnit: task.repeat && task.repeat.unit !== "weekday" ? task.repeat.unit : "day",
          effectiveColor: resolveColor(task.color, task.assigneeId, colors),
        }}
        lists={lists.map((l) => ({ id: l.id, label: `${l.emoji} ${l.name}` }))}
        members={members.map((m) => ({ id: m.userId, label: m.displayName, color: m.color }))}
      />
      <TaskExtras
        taskId={task.id}
        items={items.map((i) => ({ id: i.id, title: i.title, done: i.done }))}
        comments={comments.map((c) => {
          const m = members.find((x) => x.userId === c.authorId);
          const name = m?.displayName ?? "Former member";
          return { id: c.id, author: name, authorColor: m?.color ?? null, initial: initial(name), body: c.body,
            when: commentTime(c.createdAt, s.membership.timezone), mine: c.authorId === s.user.id };
        })}
      />
    </div>
  );
}
