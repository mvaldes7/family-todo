-- Web Push subscriptions (one row per device). Additive only (one new table + two functions): safe to apply
-- before the app code that uses it ships. drizzle-kit generate output, with RLS/grants/functions appended by hand.
CREATE TABLE "push_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"family_id" uuid NOT NULL,
	"endpoint" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "push_subscriptions_endpoint_unique" UNIQUE("endpoint"),
	CONSTRAINT "push_subscriptions_endpoint_chk" CHECK ("push_subscriptions"."endpoint" ~ '^https://' and length("push_subscriptions"."endpoint") <= 2048),
	CONSTRAINT "push_subscriptions_keys_chk" CHECK (length("push_subscriptions"."p256dh") between 1 and 256 and length("push_subscriptions"."auth") between 1 and 64),
	CONSTRAINT "push_subscriptions_ua_chk" CHECK ("push_subscriptions"."user_agent" is null or length("push_subscriptions"."user_agent") <= 512)
);
--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_member_fk" FOREIGN KEY ("family_id","user_id") REFERENCES "public"."family_members"("family_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "push_subscriptions_user_idx" ON "push_subscriptions" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Own rows only: no UPDATE (re-subscribing replaces the row).
GRANT SELECT, DELETE ON public.push_subscriptions TO app_rw;--> statement-breakpoint
GRANT INSERT (user_id, family_id, endpoint, p256dh, auth, user_agent) ON public.push_subscriptions TO app_rw;--> statement-breakpoint
CREATE POLICY push_subscriptions_select_own ON public.push_subscriptions FOR SELECT TO app_rw
  USING (user_id = app.current_user_id());--> statement-breakpoint
CREATE POLICY push_subscriptions_insert_own ON public.push_subscriptions FOR INSERT TO app_rw
  WITH CHECK (user_id = app.current_user_id() AND app.is_family_member(family_id));--> statement-breakpoint
CREATE POLICY push_subscriptions_delete_own ON public.push_subscriptions FOR DELETE TO app_rw
  USING (user_id = app.current_user_id());--> statement-breakpoint
-- Sender lookup: other members' devices in the caller's family. Never returns the caller's own rows.
CREATE OR REPLACE FUNCTION app.push_targets(p_family uuid, p_user_ids text[])
RETURNS TABLE (user_id text, endpoint text, p256dh text, auth text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
AS $$
  SELECT s.user_id, s.endpoint, s.p256dh, s.auth
    FROM public.push_subscriptions s
   WHERE app.is_family_member(p_family)
     AND s.family_id = p_family
     AND s.user_id = ANY(p_user_ids)
     AND s.user_id <> app.current_user_id()
$$;--> statement-breakpoint
-- Drops an endpoint the push service reported gone (404/410), or one being re-claimed on a shared device.
-- Limited to the caller's family.
CREATE OR REPLACE FUNCTION app.forget_push_endpoint(p_endpoint text) RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public
AS $$
  DELETE FROM public.push_subscriptions s
   WHERE s.endpoint = p_endpoint AND app.is_family_member(s.family_id)
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.push_targets(uuid, text[]), app.forget_push_endpoint(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.push_targets(uuid, text[]), app.forget_push_endpoint(text) TO app_rw;
