"use server";
import { revalidatePath } from "next/cache";
import { createTask, setTaskDone } from "@/lib/data/tasks";
import { ValidationError } from "@/lib/validate";
import { withFamily } from "@/lib/server/data";

export type AddTaskState = { error?: string; ok?: number };

export async function addTaskAction(prev: AddTaskState, form: FormData): Promise<AddTaskState> {
  try {
    await withFamily((s) =>
      createTask(s, {
        title: form.get("title"), listId: form.get("listId"), assignee: form.get("assignee"),
        dueDate: form.get("dueDate"), dueTime: form.get("dueTime"), important: form.get("important"),
      }),
    );
  } catch (e) {
    if (e instanceof ValidationError) return { error: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: (prev.ok ?? 0) + 1 };
}

export async function toggleTaskAction(id: string, done: boolean): Promise<void> {
  await withFamily((s) => setTaskDone(s, id, done));
  revalidatePath("/", "layout");
}
