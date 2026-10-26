"use server";
import { revalidatePath } from "next/cache";
import {
  addChecklistItem, addComment, deleteChecklistItem, deleteComment, moveChecklistItem, renameChecklistItem, setChecklistItemDone,
} from "@/lib/data/task-extras";
import { ValidationError } from "@/lib/validate";
import { withFamily } from "@/lib/server/data";

export type ExtrasState = { error?: string; ok?: number };

/** Checklist + comment mutations from the task detail screen. Stays on the page; bumps ok so inputs can reset. */
export async function extrasAction(prev: ExtrasState, form: FormData): Promise<ExtrasState> {
  const op = form.get("op"), id = form.get("id"), task = form.get("taskId");
  try {
    await withFamily(async (s) => {
      switch (op) {
        case "add-item": return void (await addChecklistItem(s, task, form.get("title")));
        case "rename-item": return renameChecklistItem(s, id, form.get("title"));
        case "check-item": return setChecklistItemDone(s, id, form.get("done") === "true");
        case "up-item": return moveChecklistItem(s, id, -1);
        case "down-item": return moveChecklistItem(s, id, 1);
        case "delete-item": return deleteChecklistItem(s, id);
        case "add-comment": return void (await addComment(s, task, form.get("body")));
        case "delete-comment": return deleteComment(s, id);
        default: throw new ValidationError("Unknown action.");
      }
    });
  } catch (e) {
    if (e instanceof ValidationError) return { error: e.message, ok: prev.ok };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: (prev.ok ?? 0) + 1 };
}
