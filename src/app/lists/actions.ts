"use server";
import { revalidatePath } from "next/cache";
import { createList, deleteList, updateList } from "@/lib/data/lists";
import { getListDoneHistory } from "@/lib/data/tasks";
import { listMembers } from "@/lib/family";
import { ValidationError } from "@/lib/validate";
import { withFamily, withFamilyAlertWrite } from "@/lib/server/data";
import { doneRowProps } from "../task-view";
import type { TaskRowProps } from "../task-row";

export type ListState = { error?: string; ok?: number };

async function run(prev: ListState, fn: () => Promise<unknown>): Promise<ListState> {
  try {
    await fn();
  } catch (e) {
    if (e instanceof ValidationError) return { error: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: (prev.ok ?? 0) + 1 };
}

export async function createListAction(prev: ListState, form: FormData): Promise<ListState> {
  return run(prev, () => withFamily((s) => createList(s, { name: form.get("name"), emoji: form.get("emoji") })));
}

export async function updateListAction(prev: ListState, form: FormData): Promise<ListState> {
  const id = form.get("id");
  if (form.get("intent") === "delete") return run(prev, () => withFamilyAlertWrite((s) => deleteList(s, id)));
  return run(prev, () => withFamily((s) => updateList(s, id, { name: form.get("name"), emoji: form.get("emoji") })));
}

/** Next page of older list completions for the Done section "Show more" control. */
export async function loadListDoneAction(listId: string, before: string): Promise<{ tasks: TaskRowProps[]; next: string | null }> {
  return withFamily(async (s, m) => {
    const [page, members] = await Promise.all([
      getListDoneHistory(s, { listId, before }),
      listMembers(s.tx),
    ]);
    const color = new Map(members.map((x) => [x.userId, x.color]));
    const now = new Date();
    return {
      tasks: page.tasks.map((t) => doneRowProps(t, m.timezone, t.assigneeId ? color.get(t.assigneeId) ?? null : null, now)),
      next: page.next,
    };
  });
}
