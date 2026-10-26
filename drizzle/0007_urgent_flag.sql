-- Priority matrix: urgent flag on tasks. The important axis reuses the existing "important" column.
-- Additive and safe before the app ships: NOT NULL DEFAULT false, so inserts that omit it (current
-- prod code) keep working. RLS: tasks_* policies are row-level and already cover the new column;
-- app_rw only has column-level INSERT/UPDATE on tasks, so it gets grants for it below.
ALTER TABLE "tasks" ADD COLUMN "is_urgent" boolean DEFAULT false NOT NULL;--> statement-breakpoint
GRANT INSERT (is_urgent) ON public.tasks TO app_rw;--> statement-breakpoint
GRANT UPDATE (is_urgent) ON public.tasks TO app_rw;
