-- Lists and tasks, family-scoped with RLS. Hand edits after drizzle-kit generate:
-- unique index moved before the composite FK that needs it; assignee FK narrowed to SET NULL (assignee_id)
-- so removing a member makes their tasks 'Together' instead of nulling family_id; RLS/grants appended.
CREATE TABLE "lists" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"family_id" uuid NOT NULL,
	"name" text NOT NULL,
	"emoji" text DEFAULT '📋' NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lists_name_chk" CHECK (length(btrim("lists"."name")) between 1 and 40),
	CONSTRAINT "lists_emoji_chk" CHECK (length("lists"."emoji") between 1 and 16)
);
--> statement-breakpoint
CREATE TABLE "tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"family_id" uuid NOT NULL,
	"list_id" uuid NOT NULL,
	"title" text NOT NULL,
	"notes" text,
	"assignee_id" text,
	"color" text,
	"due_at" timestamp with time zone,
	"important" boolean DEFAULT false NOT NULL,
	"completed_at" timestamp with time zone,
	"completed_by" text,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tasks_title_chk" CHECK (length(btrim("tasks"."title")) between 1 and 200),
	CONSTRAINT "tasks_notes_chk" CHECK ("tasks"."notes" is null or length("tasks"."notes") <= 2000),
	CONSTRAINT "tasks_color_chk" CHECK ("tasks"."color" is null or "tasks"."color" ~ '^#[0-9a-fA-F]{6}$'),
	CONSTRAINT "tasks_completed_chk" CHECK ("tasks"."completed_by" is null or "tasks"."completed_at" is not null)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "lists_family_id_id_key" ON "lists" USING btree ("family_id","id");
--> statement-breakpoint
ALTER TABLE "lists" ADD CONSTRAINT "lists_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_completed_by_user_id_fk" FOREIGN KEY ("completed_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_list_fk" FOREIGN KEY ("family_id","list_id") REFERENCES "public"."lists"("family_id","id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_assignee_fk" FOREIGN KEY ("family_id","assignee_id") REFERENCES "public"."family_members"("family_id","user_id") ON DELETE set null ("assignee_id") ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "lists_family_sort_idx" ON "lists" USING btree ("family_id","sort");
--> statement-breakpoint
CREATE INDEX "tasks_family_list_idx" ON "tasks" USING btree ("family_id","list_id","sort");
--> statement-breakpoint
CREATE INDEX "tasks_family_assignee_idx" ON "tasks" USING btree ("family_id","assignee_id");
--> statement-breakpoint
ALTER TABLE public.lists ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT, DELETE ON public.lists TO app_rw;--> statement-breakpoint
GRANT INSERT (family_id, name, emoji, sort) ON public.lists TO app_rw;--> statement-breakpoint
GRANT UPDATE (name, emoji, sort) ON public.lists TO app_rw;--> statement-breakpoint
GRANT SELECT, DELETE ON public.tasks TO app_rw;--> statement-breakpoint
GRANT INSERT (family_id, list_id, title, notes, assignee_id, color, due_at, important, sort, created_by) ON public.tasks TO app_rw;--> statement-breakpoint
GRANT UPDATE (list_id, title, notes, assignee_id, color, due_at, important, completed_at, completed_by, sort, updated_at) ON public.tasks TO app_rw;--> statement-breakpoint
CREATE POLICY lists_select ON public.lists FOR SELECT TO app_rw USING (app.is_family_member(family_id));--> statement-breakpoint
CREATE POLICY lists_insert ON public.lists FOR INSERT TO app_rw WITH CHECK (app.is_family_member(family_id));--> statement-breakpoint
CREATE POLICY lists_update ON public.lists FOR UPDATE TO app_rw
  USING (app.is_family_member(family_id)) WITH CHECK (app.is_family_member(family_id));--> statement-breakpoint
CREATE POLICY lists_delete ON public.lists FOR DELETE TO app_rw USING (app.is_family_member(family_id));--> statement-breakpoint
CREATE POLICY tasks_select ON public.tasks FOR SELECT TO app_rw USING (app.is_family_member(family_id));--> statement-breakpoint
CREATE POLICY tasks_insert ON public.tasks FOR INSERT TO app_rw
  WITH CHECK (app.is_family_member(family_id) AND created_by = app.current_user_id());--> statement-breakpoint
CREATE POLICY tasks_update ON public.tasks FOR UPDATE TO app_rw
  USING (app.is_family_member(family_id))
  WITH CHECK (app.is_family_member(family_id) AND (completed_by IS NULL OR completed_by = app.current_user_id()));--> statement-breakpoint
CREATE POLICY tasks_delete ON public.tasks FOR DELETE TO app_rw USING (app.is_family_member(family_id));--> statement-breakpoint
-- New families start with a default "Home" list.
CREATE OR REPLACE FUNCTION app.create_family(p_name text, p_display_name text, p_color text) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public
AS $$
DECLARE
  uid text := app.current_user_id();
  fid uuid;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.families (name, created_by) VALUES (p_name, uid) RETURNING id INTO fid;
  INSERT INTO public.family_members (family_id, user_id, display_name, color, role)
    VALUES (fid, uid, p_display_name, p_color, 'owner');
  INSERT INTO public.lists (family_id, name, emoji, sort) VALUES (fid, 'Home', '🏠', 0);
  RETURN fid;
END
$$;
