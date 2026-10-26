// Notification text. Kept short: lock screens truncate.
export type PushPayload = { title: string; body: string; url: string };

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

export const assignedPayload = (actor: string, taskId: string, title: string): PushPayload =>
  ({ title: `${actor} assigned you a task`, body: clip(title, 120), url: `/tasks/${taskId}` });

export const commentPayload = (actor: string, taskId: string, title: string, body: string): PushPayload =>
  ({ title: clip(`${actor} commented on “${title}”`, 80), body: clip(body, 140), url: `/tasks/${taskId}` });

export const togetherDonePayload = (actor: string, taskId: string, title: string): PushPayload =>
  ({ title: `${actor} completed a Together task`, body: clip(title, 120), url: `/tasks/${taskId}` });

/** Lock-screen privacy: generic text, no task title or comment; tapping still opens the task. */
export const redactPayload = (p: PushPayload): PushPayload => ({ title: "Family To-Do", body: "You have a new update", url: p.url });

export const payloadFor = (p: PushPayload, hideDetails: boolean): PushPayload => (hideDetails ? redactPayload(p) : p);
