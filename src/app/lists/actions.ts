"use server";
import { revalidatePath } from "next/cache";
import { createList, deleteList, updateList } from "@/lib/data/lists";
import { ValidationError } from "@/lib/validate";
import { withFamily } from "@/lib/server/data";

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
  if (form.get("intent") === "delete") return run(prev, () => withFamily((s) => deleteList(s, id)));
  return run(prev, () => withFamily((s) => updateList(s, id, { name: form.get("name"), emoji: form.get("emoji") })));
}
