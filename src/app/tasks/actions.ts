"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createTask, deleteTask, getTask, renameTask, setTaskDone, updateTask } from "@/lib/data/tasks";
import { listMembers } from "@/lib/family";
import { addChecklistItem } from "@/lib/data/task-extras";
import { newChecklistTitles } from "@/lib/checklist";
import { assignedPayload, togetherDonePayload } from "@/lib/push/payload";
import { assignmentRecipients, togetherCompletionRecipients } from "@/lib/push/recipients";
import { notifyLater } from "@/lib/server/push";
import { safeNext, ValidationError } from "@/lib/validate";
import { NO_FAMILY_TEXT, SIGNED_OUT_TEXT } from "@/lib/autosave";
import { NoFamilyError, NotSignedInError, withFamily, withFamilyAlertWrite } from "@/lib/server/data";

/** Complete/reopen, then (after commit) push to the rest of the family if a Together task was completed. */
async function setDoneAndNotify(id: unknown, done: boolean): Promise<void> {
  const r = await withFamilyAlertWrite(async (s, m) => {
    const before = await getTask(s, id);
    await setTaskDone(s, id, done);
    if (!before) return null;
    const members = before.assigneeId === null && done && !before.completedAt ? (await listMembers(s.tx)).map((x) => x.userId) : [];
    return { who: { userId: s.userId, familyId: s.familyId }, actor: m.displayName, before, to: togetherCompletionRecipients(s.userId, before, done, members) };
  });
  if (r) notifyLater(r.who, r.to, togetherDonePayload(r.actor, r.before.id, r.before.title));
}

export type AddTaskState = { error?: string; ok?: number };

export async function addTaskAction(prev: AddTaskState, form: FormData): Promise<AddTaskState> {
  try {
    const r = await withFamilyAlertWrite(async (s, m) => {
      const id = await createTask(s, {
        title: form.get("title"), listId: form.get("listId"), assignee: form.get("assignee"),
        dueDate: form.get("dueDate"), dueTime: form.get("dueTime"), important: form.get("important"), urgent: form.get("urgent"),
        repeat: form.get("repeat"), repeatEvery: form.get("repeatEvery"), repeatUnit: form.get("repeatUnit"),
        alert: form.get("alert"), alert2: form.get("alert2"),
        notes: form.get("notes"),
      });
      // Checklist items are inserted in the same withFamily transaction, so a bad item rolls back the task too.
      for (const title of newChecklistTitles(form.getAll("checklist"))) await addChecklistItem(s, id, title);
      const t = await getTask(s, id);
      return { who: { userId: s.userId, familyId: s.familyId }, actor: m.displayName, id, title: t?.title ?? "", to: assignmentRecipients(s.userId, null, t?.assigneeId ?? null) };
    });
    notifyLater(r.who, r.to, assignedPayload(r.actor, r.id, r.title));
  } catch (e) {
    if (e instanceof ValidationError) return { error: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: (prev.ok ?? 0) + 1 };
}

export async function toggleTaskAction(id: string, done: boolean): Promise<void> {
  await setDoneAndNotify(id, done);
  revalidatePath("/", "layout");
}

export type SaveTaskState = { error?: string; ok?: number; code?: "auth" };

/** Auth/family failures as a result the client can show (thrown errors reach the client redacted in production). */
function authResult(e: unknown): SaveTaskState | null {
  if (e instanceof NotSignedInError) return { error: SIGNED_OUT_TEXT, code: "auth" };
  if (e instanceof NoFamilyError) return { error: NO_FAMILY_TEXT, code: "auth" };
  return null;
}

const fields = (form: FormData) => ({
  title: form.get("title"), notes: form.get("notes"), listId: form.get("listId"), assignee: form.get("assignee"),
  color: form.get("color"), dueDate: form.get("dueDate"), dueTime: form.get("dueTime"), important: form.get("important"), urgent: form.get("urgent"),
  repeat: form.get("repeat"), repeatEvery: form.get("repeatEvery"), repeatUnit: form.get("repeatUnit"),
  alert: form.get("alert"), alert2: form.get("alert2"),
});

/** Detail screen Save: stays on the detail page like Complete (refreshed in place, "Saved" shown); errors stay with the message. */
export async function saveTaskAction(prev: SaveTaskState, form: FormData): Promise<SaveTaskState> {
  try {
    const r = await withFamilyAlertWrite(async (s, m) => {
      const id = form.get("id");
      const before = await getTask(s, id);
      await updateTask(s, id, fields(form));
      const t = await getTask(s, id);
      return { who: { userId: s.userId, familyId: s.familyId }, actor: m.displayName, id: String(id), title: t?.title ?? "", to: assignmentRecipients(s.userId, before?.assigneeId ?? null, t?.assigneeId ?? null) };
    });
    notifyLater(r.who, r.to, assignedPayload(r.actor, r.id, r.title));
  } catch (e) {
    if (e instanceof ValidationError) return { error: e.message };
    const auth = authResult(e);
    if (auth) return auth;
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: (prev.ok ?? 0) + 1 };
}

export async function completeTaskAction(_: SaveTaskState, form: FormData): Promise<SaveTaskState> {
  try {
    await setDoneAndNotify(form.get("id"), form.get("done") === "true");
  } catch (e) {
    if (e instanceof ValidationError) return { error: e.message };
    const auth = authResult(e);
    if (auth) return auth;
    throw e;
  }
  // Stay on the detail page: revalidating refreshes it in place with the new state.
  revalidatePath("/", "layout");
  return {};
}

export async function deleteTaskAction(_: SaveTaskState, form: FormData): Promise<SaveTaskState> {
  try {
    await withFamilyAlertWrite((s) => deleteTask(s, form.get("id")));
  } catch (e) {
    if (e instanceof ValidationError) return { error: e.message };
    const auth = authResult(e);
    if (auth) return auth;
    throw e;
  }
  revalidatePath("/", "layout");
  redirect(safeNext(form.get("from")));
}

/** Detail title saved on blur/Enter: updates only the title (other unsaved fields stay unsaved). */
export async function renameTaskAction(prev: SaveTaskState, form: FormData): Promise<SaveTaskState> {
  try {
    await withFamily((s) => renameTask(s, form.get("id"), form.get("title")));
  } catch (e) {
    if (e instanceof ValidationError) return { error: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: (prev.ok ?? 0) + 1 };
}

/**
 * Commits a row delete after its undo window, without redirecting (the list refreshes in place).
 * Same deleteTask as deleteTaskAction, so household and RLS scoping are unchanged.
 */
export async function commitDeleteAction(id: string): Promise<SaveTaskState> {
  try {
    await withFamilyAlertWrite((s) => deleteTask(s, id));
  } catch (e) {
    if (e instanceof ValidationError) return { error: e.message };
    const auth = authResult(e);
    if (auth) return auth;
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: 1 };
}
