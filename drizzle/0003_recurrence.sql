-- Recurrence: repeat rule on tasks, plus a link to the occurrence spawned on completion.
-- Hand-written (drizzle-kit snapshot updated alongside). RLS: existing tasks_* policies are
-- row-level and already cover the new columns; app_rw gets column grants for them below.
ALTER TABLE "tasks" ADD COLUMN "repeat_unit" text;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "repeat_every" smallint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "next_task_id" uuid;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_repeat_unit_chk" CHECK ("repeat_unit" is null or "repeat_unit" in ('day','weekday','week','month'));--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_repeat_every_chk" CHECK ("repeat_every" between 1 and 99 and ("repeat_unit" is distinct from 'weekday' or "repeat_every" = 1));--> statement-breakpoint
CREATE UNIQUE INDEX "tasks_family_id_id_key" ON "tasks" USING btree ("family_id","id");--> statement-breakpoint
-- Same-family link only; deleting the next occurrence just clears the pointer.
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_next_task_fk" FOREIGN KEY ("family_id","next_task_id") REFERENCES "public"."tasks"("family_id","id") ON DELETE set null ("next_task_id") ON UPDATE no action;--> statement-breakpoint
GRANT INSERT (repeat_unit, repeat_every) ON public.tasks TO app_rw;--> statement-breakpoint
GRANT UPDATE (repeat_unit, repeat_every, next_task_id) ON public.tasks TO app_rw;
