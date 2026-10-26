-- Activity feed: append-only family timeline. Additive only (one new table): safe to apply before the app
-- code that writes it ships. drizzle-kit output; hand edits: task FK narrowed to SET NULL (task_id) so a deleted
-- task keeps its events (title snapshot in task_title) and family_id; RLS/grants appended.
CREATE TABLE "activity_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"family_id" uuid NOT NULL,
	"actor_id" text NOT NULL,
	"type" text NOT NULL,
	"task_id" uuid,
	"task_title" text,
	"meta" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "activity_events_type_chk" CHECK (type in ('task_created','task_completed','task_uncompleted','task_reassigned','task_deleted','list_created','comment_posted','checklist_checked')),
	CONSTRAINT "activity_events_title_chk" CHECK ("activity_events"."task_title" is null or length("activity_events"."task_title") <= 200),
	CONSTRAINT "activity_events_meta_chk" CHECK (jsonb_typeof("activity_events"."meta") = 'object' and pg_column_size("activity_events"."meta") <= 2048)
);
--> statement-breakpoint
ALTER TABLE "activity_events" ADD CONSTRAINT "activity_events_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_events" ADD CONSTRAINT "activity_events_actor_fk" FOREIGN KEY ("family_id","actor_id") REFERENCES "public"."family_members"("family_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_events" ADD CONSTRAINT "activity_events_task_fk" FOREIGN KEY ("family_id","task_id") REFERENCES "public"."tasks"("family_id","id") ON DELETE set null ("task_id") ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activity_events_family_created_idx" ON "activity_events" USING btree ("family_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE public.activity_events ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Append-only for the app: no UPDATE or DELETE grant (or policy). Rows go away only with the family/member.
GRANT SELECT ON public.activity_events TO app_rw;--> statement-breakpoint
GRANT INSERT (family_id, actor_id, type, task_id, task_title, meta) ON public.activity_events TO app_rw;--> statement-breakpoint
CREATE POLICY activity_events_select ON public.activity_events FOR SELECT TO app_rw USING (app.is_family_member(family_id));--> statement-breakpoint
CREATE POLICY activity_events_insert ON public.activity_events FOR INSERT TO app_rw
  WITH CHECK (app.is_family_member(family_id) AND actor_id = app.current_user_id());
