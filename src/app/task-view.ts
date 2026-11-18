import { formatDue } from "@/lib/format";
import { checklistLabel } from "@/lib/checklist";
import { shortDay } from "@/lib/my-tasks";
import type { Task } from "@/lib/data/tasks";
import type { TaskRowProps } from "./task-row";

/** Server-side: shape a task for <TaskRow>. Meta = due · list (mockup: "Due 8:00 PM · Home"). */
export function rowProps(t: Task, tz: string, ring: string | null, now = new Date(), showList = true): TaskRowProps {
  const due = t.dueAt ? formatDue(t.dueAt, now, tz) : null;
  const meta = [due?.text, t.repeat ? "↻" : null, checklistLabel(t.checklistDone, t.checklistTotal), showList ? t.listName : null].filter(Boolean).join(" · ");
  return { id: t.id, title: t.title, meta, overdue: Boolean(due?.overdue), done: Boolean(t.completedAt), ring: t.color ?? ring, important: t.important };
}

/** List-page Done history: completed date (not due), no list name (already on the list). */
export function doneRowProps(t: Task, tz: string, ring: string | null, now = new Date()): TaskRowProps {
  const when = t.completedAt ? shortDay(t.completedAt, now, tz, false) : null;
  const meta = [when?.text, checklistLabel(t.checklistDone, t.checklistTotal)].filter(Boolean).join(" · ");
  return { id: t.id, title: t.title, meta, overdue: false, done: true, ring: t.color ?? ring, important: t.important };
}
