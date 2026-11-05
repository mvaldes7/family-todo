-- Daily 9 AM summary: per-user time zone (default LA), opt-out flag, and idempotency date. Additive and safe
-- before the app ships (NOT NULL DEFAULTs; sent_on nullable). drizzle-kit generate output + hand-written tail.
ALTER TABLE "family_members" ADD COLUMN "time_zone" text DEFAULT 'America/Los_Angeles' NOT NULL;--> statement-breakpoint
ALTER TABLE "family_members" ADD COLUMN "daily_summary_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "family_members" ADD COLUMN "daily_summary_sent_on" date;--> statement-breakpoint
ALTER TABLE public.family_members ADD CONSTRAINT family_members_time_zone_chk CHECK (length(time_zone) between 1 and 64);--> statement-breakpoint
-- Members may change only their own prefs (existing members_update_self policy). sent_on is not granted.
GRANT UPDATE (time_zone, daily_summary_enabled) ON public.family_members TO app_rw;--> statement-breakpoint
-- Cron claim: marks every opted-in member with a push device whose local time is 09:00-11:59 and who has no
-- summary for today's local date yet, and returns them. One UPDATE = atomic, so overlapping/duplicate cron runs
-- (two schedules for PST/PDT, retries) send at most once per member per local day.
-- Only callable with no app.user_id set (the cron's system transaction), never from a signed-in request.
CREATE FUNCTION app.claim_daily_summaries(p_now timestamptz)
RETURNS TABLE (user_id text, family_id uuid, time_zone text, local_date date)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public
AS $$
  UPDATE public.family_members m
     SET daily_summary_sent_on = (p_now AT TIME ZONE m.time_zone)::date
   WHERE app.current_user_id() IS NULL
     AND m.daily_summary_enabled
     AND extract(hour from (p_now AT TIME ZONE m.time_zone)) BETWEEN 9 AND 11
     AND m.daily_summary_sent_on IS DISTINCT FROM (p_now AT TIME ZONE m.time_zone)::date
     AND EXISTS (SELECT 1 FROM public.push_subscriptions s WHERE s.user_id = m.user_id AND s.family_id = m.family_id)
  RETURNING m.user_id, m.family_id, m.time_zone, m.daily_summary_sent_on
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.claim_daily_summaries(timestamptz) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.claim_daily_summaries(timestamptz) TO app_rw;
