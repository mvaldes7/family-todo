import { revalidatePath } from "next/cache";
import { deleteTask } from "@/lib/data/tasks";
import { isSameOriginRequest } from "@/lib/same-origin";
import { NoFamilyError, NotSignedInError, withFamilyAlertWrite } from "@/lib/server/data";
import { ValidationError } from "@/lib/validate";

export const dynamic = "force-dynamic";

/**
 * Commits a pending row delete when the page is hidden or closed (navigator.sendBeacon or keepalive fetch).
 * Uses the existing session cookie and deleteTask, so household scoping and RLS are unchanged.
 * Idempotent: a task that is already gone, or belongs to another household, is a no-op.
 */
export async function POST(req: Request): Promise<Response> {
  if (!isSameOriginRequest(req.headers, req.url)) return Response.json({ error: "Forbidden" }, { status: 403 });
  let id: unknown;
  try {
    const body = (await req.json()) as { id?: unknown };
    id = body?.id;
  } catch {
    return Response.json({ error: "Bad request" }, { status: 400 });
  }
  if (typeof id !== "string") return Response.json({ error: "Bad request" }, { status: 400 });
  try {
    await withFamilyAlertWrite((s) => deleteTask(s, id));
  } catch (e) {
    if (e instanceof NotSignedInError) return Response.json({ error: "Signed out" }, { status: 401 });
    if (e instanceof NoFamilyError) return Response.json({ error: "No household" }, { status: 403 });
    if (e instanceof ValidationError) return Response.json({ ok: true, deleted: false });
    throw e;
  }
  revalidatePath("/", "layout");
  return Response.json({ ok: true, deleted: true });
}
