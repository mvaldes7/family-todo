"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createTask, deleteTask, setTaskDone, updateTask } from "@/lib/data/tasks";
import { safeNext, ValidationError } from "@/lib/validate";
import { withFamily } from "@/lib/server/data";

export type AddTaskState = { error?: string; ok?: number };

export async function addTaskAction(prev: AddTaskState, form: FormData): Promise<AddTaskState> {
  try {
    await withFamily((s) =>
      createTask(s, {
        title: form.get("title"), listId: form.get("listId"), assignee: form.get("assignee"),
        dueDate: form.get("dueDate"), dueTime: form.get("dueTime"), important: form.get("important"), urgent: form.get("urgent"),
        repeat: form.get("repeat"), repeatEvery: form.get("repeatEvery"), repeatUnit: form.get("repeatUnit"),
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

export type SaveTaskState = { error?: string };

const fields = (form: FormData) => ({
  title: form.get("title"), notes: form.get("notes"), listId: form.get("listId"), assignee: form.get("assignee"),
  color: form.get("color"), dueDate: form.get("dueDate"), dueTime: form.get("dueTime"), important: form.get("important"), urgent: form.get("urgent"),
  repeat: form.get("repeat"), repeatEvery: form.get("repeatEvery"), repeatUnit: form.get("repeatUnit"),
});

/** Detail screen Save: on success navigate back (the screen closes); on error stay with the message. */
export async function saveTaskAction(_: SaveTaskState, form: FormData): Promise<SaveTaskState> {
  try {
    await withFamily((s) => updateTask(s, form.get("id"), fields(form)));
  } catch (e) {
    if (e instanceof ValidationError) return { error: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  redirect(safeNext(form.get("from")));
}

export async function completeTaskAction(_: SaveTaskState, form: FormData): Promise<SaveTaskState> {
  try {
    await withFamily((s) => setTaskDone(s, form.get("id"), form.get("done") === "true"));
  } catch (e) {
    if (e instanceof ValidationError) return { error: e.message };
    throw e;
  }
  // Stay on the detail page: revalidating refreshes it in place with the new state.
  revalidatePath("/", "layout");
  return {};
}

export async function deleteTaskAction(_: SaveTaskState, form: FormData): Promise<SaveTaskState> {
  try {
    await withFamily((s) => deleteTask(s, form.get("id")));
  } catch (e) {
    if (e instanceof ValidationError) return { error: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  redirect(safeNext(form.get("from")));
}
