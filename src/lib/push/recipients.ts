// Who gets a push for each event. Pure functions (unit-tested). The actor is never notified.
type TaskLike = { assigneeId: string | null; createdBy: string; completedAt?: Date | null };

const uniqExcept = (ids: (string | null | undefined)[], actorId: string) =>
  [...new Set(ids.filter((x): x is string => !!x && x !== actorId))];

/** New task or reassignment: only the new assignee, and only if it changed and isn't the actor. */
export function assignmentRecipients(actorId: string, prevAssigneeId: string | null, nextAssigneeId: string | null): string[] {
  if (!nextAssigneeId || nextAssigneeId === prevAssigneeId) return [];
  return uniqExcept([nextAssigneeId], actorId);
}

/** Comment: the task's assignee and its creator (owner), minus the commenter. */
export function commentRecipients(actorId: string, task: TaskLike): string[] {
  return uniqExcept([task.assigneeId, task.createdBy], actorId);
}

/** Together task (no assignee) going open -> done: every other family member. */
export function togetherCompletionRecipients(actorId: string, before: TaskLike, done: boolean, memberIds: string[]): string[] {
  if (!done || before.assigneeId !== null || before.completedAt) return [];
  return uniqExcept(memberIds, actorId);
}
