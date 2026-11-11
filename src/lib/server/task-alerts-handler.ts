// HTTP boundary with injected I/O: never log headers, request bodies, task details or raw errors.
import type { AlertResult } from "./task-alerts-core.ts";

type Deps = {
  authorized: (authorization: string | null) => boolean;
  enabled: () => boolean;
  run: (now: Date) => Promise<AlertResult>;
  log: (line: string) => void;
};

export async function handleTaskAlerts(req: Request, deps: Deps): Promise<Response> {
  const reply = (httpStatus: number, result: { status: "ok" | "disabled" | "error" | "unauthorized" } & Partial<Omit<AlertResult, "status">>) => {
    deps.log(JSON.stringify({ event: "task-alerts", httpStatus, ...result }));
    return Response.json(result, { status: httpStatus });
  };
  if (!deps.authorized(req.headers.get("authorization"))) return reply(401, { status: "unauthorized" });
  if (!deps.enabled()) return reply(200, { status: "disabled" });
  try {
    return reply(200, await deps.run(new Date()));
  } catch {
    return reply(500, { status: "error" });
  }
}
