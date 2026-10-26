// Activity line wording (pure; unit tested).
export type Ev = { type: string; taskTitle: string | null; meta: Record<string, string | null> };

const q = (s: string | null | undefined) => `“${s ?? "a task"}”`;

/** names: userId -> display name. Assignee null = Together. Returns the text after the actor's name. */
export function describeEvent(e: Ev, names: Map<string, string>): string {
  const who = (id: string | null | undefined) => (id ? names.get(id) ?? "a former member" : "Together");
  switch (e.type) {
    case "task_created": return `added ${q(e.taskTitle)}${e.meta.list ? ` to ${e.meta.list}` : ""}`;
    case "task_completed": return `completed ${q(e.taskTitle)}`;
    case "task_uncompleted": return `marked ${q(e.taskTitle)} not done`;
    case "task_reassigned": return `moved ${q(e.taskTitle)} from ${who(e.meta.from)} to ${who(e.meta.to)}`;
    case "task_deleted": return `deleted ${q(e.taskTitle)}`;
    case "list_created": return `created the list ${[e.meta.emoji, e.meta.name].filter(Boolean).join(" ")}`;
    case "comment_posted": return `commented on ${q(e.taskTitle)}${e.meta.excerpt ? `: “${e.meta.excerpt}”` : ""}`;
    case "checklist_checked": return `checked off ${e.meta.item ? `“${e.meta.item}”` : "an item"} in ${q(e.taskTitle)}`;
    default: return "did something";
  }
}

export const ACTIVITY_ICONS: Record<string, string> = {
  task_created: "＋", task_completed: "✓", task_uncompleted: "↺", task_reassigned: "⇄", task_deleted: "🗑",
  list_created: "≡", comment_posted: "💬", checklist_checked: "☑",
};

/** Comment excerpt for meta: first line-ish, max 80 chars. */
export function excerpt(body: string, max = 80): string {
  const one = body.replace(/\s+/g, " ").trim();
  return one.length > max ? one.slice(0, max - 1) + "…" : one;
}

/** Day heading in tz: "Today", "Yesterday", else "Mon, Oct 19". */
export function dayLabel(at: Date, now: Date, tz: string): string {
  const d = (x: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(x);
  const a = d(at), today = d(now), yest = d(new Date(now.getTime() - 86400000));
  if (a === today) return "Today";
  if (a === yest) return "Yesterday";
  return new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric" }).format(at);
}

export const timeLabel = (at: Date, tz: string) =>
  new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(at);
