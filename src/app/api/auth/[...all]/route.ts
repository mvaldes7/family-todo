import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/lib/server/auth";

const notConfigured = () => Response.json({ error: "Sign-in is not configured yet." }, { status: 503 });

export async function GET(req: Request) {
  const a = getAuth();
  return a ? toNextJsHandler(a).GET(req) : notConfigured();
}
export async function POST(req: Request) {
  const a = getAuth();
  return a ? toNextJsHandler(a).POST(req) : notConfigured();
}
