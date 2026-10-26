-- Per-device lock-screen privacy for Web Push. Additive and safe before the app ships: NOT NULL DEFAULT false,
-- so current prod inserts (which omit it) keep working. push_targets gains a trailing hide_details column;
-- current prod code reads it with select * and ignores extra columns. drizzle-kit generate output + hand-written tail.
ALTER TABLE "push_subscriptions" ADD COLUMN "hide_details" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Own rows only, and only this column (no UPDATE grant on anything else).
GRANT UPDATE (hide_details) ON public.push_subscriptions TO app_rw;--> statement-breakpoint
CREATE POLICY push_subscriptions_update_own ON public.push_subscriptions FOR UPDATE TO app_rw
  USING (user_id = app.current_user_id()) WITH CHECK (user_id = app.current_user_id());--> statement-breakpoint
-- Return type changes, so drop + recreate (same body and guards as 0008, plus hide_details), then re-grant.
DROP FUNCTION app.push_targets(uuid, text[]);--> statement-breakpoint
CREATE FUNCTION app.push_targets(p_family uuid, p_user_ids text[])
RETURNS TABLE (user_id text, endpoint text, p256dh text, auth text, hide_details boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
AS $$
  SELECT s.user_id, s.endpoint, s.p256dh, s.auth, s.hide_details
    FROM public.push_subscriptions s
   WHERE app.is_family_member(p_family)
     AND s.family_id = p_family
     AND s.user_id = ANY(p_user_ids)
     AND s.user_id <> app.current_user_id()
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.push_targets(uuid, text[]) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.push_targets(uuid, text[]) TO app_rw;
