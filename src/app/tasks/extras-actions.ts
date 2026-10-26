"use server";
import { revalidatePath } from "next/cache";
import {
  addChecklistItem, addComment, deleteChecklistItem, deleteComment, moveChecklistItem, renameChecklistItem, setChecklistItemDone,
} from "@/lib/data/task-extras";
import { cleanComment } from "@/lib/checklist";
import { getTask } from "@/lib/data/tasks";
import { commentPayload } from "@/lib/push/payload";
import { commentRecipients } from "@/lib/push/recipients";
import { notifyLater } from "@/lib/server/push";
import { ValidationError } from "@/lib/validate";
import { withFamily } from "@/lib/server/data";

export type ExtrasState = { error?: string; ok?: number };

/** Checklist + comment mutations from the task detail screen. Stays on the page; bumps ok so inputs can reset. */
export async function extrasAction(prev: ExtrasState, form: FormData): Promise<ExtrasState> {
  const op = form.get("op"), id = form.get("id"), task = form.get("taskId");
  try {
    const push = await withFamily(async (s, m) => {
      if (op === "add-comment") {
        await addComment(s, task, form.get("body"));
        const t = await getTask(s, task);
        return t ? { who: { userId: s.userId, familyId: s.familyId }, to: commentRecipients(s.userId, t), payload: commentPayload(m.displayName, t.id, t.title, cleanComment(form.get("body"))) } : null;
      }
      switch (op) {
        case "add-item": return void (await addChecklistItem(s, task, form.get("title")));
        case "rename-item": return renameChecklistItem(s, id, form.get("title"));
        case "check-item": return setChecklistItemDone(s, id, form.get("done") === "true");
        case "up-item": return moveChecklistItem(s, id, -1);
        case "down-item": return moveChecklistItem(s, id, 1);
        case "delete-item": return deleteChecklistItem(s, id);
        case "delete-comment": return deleteComment(s, id);
        default: throw new ValidationError("Unknown action.");
      }
    });
    if (push) notifyLater(push.who, push.to, push.payload);
  } catch (e) {
    if (e instanceof ValidationError) return { error: e.message, ok: prev.ok };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: (prev.ok ?? 0) + 1 };
}
