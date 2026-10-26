-- Checklist items and comments, family-scoped with RLS. Additive only (two new tables): safe to apply before
-- the app code that uses them ships. drizzle-kit generate output, with RLS/grants appended by hand.
CREATE TABLE "task_checklist_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"family_id" uuid NOT NULL,
	"task_id" uuid NOT NULL,
	"title" text NOT NULL,
	"done" boolean DEFAULT false NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "task_checklist_items_title_chk" CHECK (length(btrim("task_checklist_items"."title")) between 1 and 200)
);
--> statement-breakpoint
CREATE TABLE "task_comments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"family_id" uuid NOT NULL,
	"task_id" uuid NOT NULL,
	"author_id" text NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "task_comments_body_chk" CHECK (length(btrim("task_comments"."body")) between 1 and 500)
);
--> statement-breakpoint
ALTER TABLE "task_checklist_items" ADD CONSTRAINT "task_checklist_items_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_checklist_items" ADD CONSTRAINT "task_checklist_items_task_fk" FOREIGN KEY ("family_id","task_id") REFERENCES "public"."tasks"("family_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_comments" ADD CONSTRAINT "task_comments_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_comments" ADD CONSTRAINT "task_comments_task_fk" FOREIGN KEY ("family_id","task_id") REFERENCES "public"."tasks"("family_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_comments" ADD CONSTRAINT "task_comments_author_fk" FOREIGN KEY ("family_id","author_id") REFERENCES "public"."family_members"("family_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "task_checklist_items_task_idx" ON "task_checklist_items" USING btree ("task_id","sort");--> statement-breakpoint
CREATE INDEX "task_comments_task_idx" ON "task_comments" USING btree ("task_id","created_at");--> statement-breakpoint
ALTER TABLE public.task_checklist_items ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.task_comments ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT, DELETE ON public.task_checklist_items TO app_rw;--> statement-breakpoint
GRANT INSERT (family_id, task_id, title, done, sort) ON public.task_checklist_items TO app_rw;--> statement-breakpoint
GRANT UPDATE (title, done, sort) ON public.task_checklist_items TO app_rw;--> statement-breakpoint
-- Comments are immutable (no UPDATE grant): post and delete only.
GRANT SELECT, DELETE ON public.task_comments TO app_rw;--> statement-breakpoint
GRANT INSERT (family_id, task_id, author_id, body) ON public.task_comments TO app_rw;--> statement-breakpoint
CREATE POLICY task_checklist_items_select ON public.task_checklist_items FOR SELECT TO app_rw USING (app.is_family_member(family_id));--> statement-breakpoint
CREATE POLICY task_checklist_items_insert ON public.task_checklist_items FOR INSERT TO app_rw WITH CHECK (app.is_family_member(family_id));--> statement-breakpoint
CREATE POLICY task_checklist_items_update ON public.task_checklist_items FOR UPDATE TO app_rw
  USING (app.is_family_member(family_id)) WITH CHECK (app.is_family_member(family_id));--> statement-breakpoint
CREATE POLICY task_checklist_items_delete ON public.task_checklist_items FOR DELETE TO app_rw USING (app.is_family_member(family_id));--> statement-breakpoint
CREATE POLICY task_comments_select ON public.task_comments FOR SELECT TO app_rw USING (app.is_family_member(family_id));--> statement-breakpoint
CREATE POLICY task_comments_insert ON public.task_comments FOR INSERT TO app_rw
  WITH CHECK (app.is_family_member(family_id) AND author_id = app.current_user_id());--> statement-breakpoint
-- Delete-own-only, enforced in the database (not just the data layer).
CREATE POLICY task_comments_delete ON public.task_comments FOR DELETE TO app_rw
  USING (app.is_family_member(family_id) AND author_id = app.current_user_id());
