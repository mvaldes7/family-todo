-- Per-task alerts (Apple Calendar style). Additive and safe before the app ships: nullable columns, a NOT NULL
-- DEFAULT pref, a BEFORE trigger that only fills alert_at/alert2_at, and a claim function nothing calls until the
-- scheduler is enabled. drizzle-kit generate output + hand-written tail.
ALTER TABLE "family_members" ADD COLUMN "task_alerts_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "alert" text;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "alert2" text;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "alert_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "alert2_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "alert_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "alert2_sent_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "tasks_alert_at_idx" ON "tasks" USING btree ("alert_at") WHERE "tasks"."alert_sent_at" is null;--> statement-breakpoint
CREATE INDEX "tasks_alert2_at_idx" ON "tasks" USING btree ("alert2_at") WHERE "tasks"."alert2_sent_at" is null;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_alert_chk" CHECK ("tasks"."alert" is null or "tasks"."alert" in ('at','5m','15m','30m','1h','2h','1d','2d','day'));--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_alert2_chk" CHECK ("tasks"."alert2" is null or ("tasks"."alert2" in ('at','5m','15m','30m','1h','2h','1d','2d','day') and "tasks"."alert" is not null));--> statement-breakpoint
-- Members may set alerts on tasks (same as other task fields). *_at and *_sent_at are not granted: the trigger
-- and the cron claim own them.
GRANT INSERT (alert, alert2) ON public.tasks TO app_rw;--> statement-breakpoint
GRANT UPDATE (alert, alert2) ON public.tasks TO app_rw;--> statement-breakpoint
GRANT UPDATE (task_alerts_enabled) ON public.family_members TO app_rw;--> statement-breakpoint
-- Fire time for one alert code. Mirrors alertFireAt() in src/lib/task-alerts.ts.
-- All-day tasks (due 23:59 local): 'day' / '1d' / '2d' = 9:00 AM local on the day / 1 / 2 days before.
-- Timed tasks: minute/hour offsets are absolute; '1d'/'2d' keep the same wall-clock time (DST-safe, like Apple).
-- A code that doesn't fit the task kind (e.g. '5m' on an all-day task) yields NULL = never fires.
CREATE FUNCTION app.task_alert_at(p_due timestamptz, p_code text, p_tz text) RETURNS timestamptz
LANGUAGE sql STABLE SET search_path = pg_catalog, public
AS $$
  SELECT CASE
    WHEN p_due IS NULL OR p_code IS NULL THEN NULL
    WHEN (p_due AT TIME ZONE p_tz)::time = time '23:59' THEN
      CASE p_code
        WHEN 'day' THEN ((p_due AT TIME ZONE p_tz)::date + time '09:00') AT TIME ZONE p_tz
        WHEN '1d'  THEN (((p_due AT TIME ZONE p_tz)::date - 1) + time '09:00') AT TIME ZONE p_tz
        WHEN '2d'  THEN (((p_due AT TIME ZONE p_tz)::date - 2) + time '09:00') AT TIME ZONE p_tz
      END
    ELSE
      CASE p_code
        WHEN 'at'  THEN p_due
        WHEN '5m'  THEN p_due - interval '5 minutes'
        WHEN '15m' THEN p_due - interval '15 minutes'
        WHEN '30m' THEN p_due - interval '30 minutes'
        WHEN '1h'  THEN p_due - interval '1 hour'
        WHEN '2h'  THEN p_due - interval '2 hours'
        WHEN '1d'  THEN ((p_due AT TIME ZONE p_tz) - interval '1 day') AT TIME ZONE p_tz
        WHEN '2d'  THEN ((p_due AT TIME ZONE p_tz) - interval '2 days') AT TIME ZONE p_tz
      END
  END
$$;--> statement-breakpoint
-- Keeps alert_at/alert2_at in sync with due_at + alert codes on every insert/update, whatever the code path
-- (create, edit, repeat occurrence). A changed fire time clears *_sent_at, so editing reschedules the alert.
CREATE FUNCTION app.tasks_alert_times() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public
AS $$
DECLARE tz text;
BEGIN
  SELECT f.timezone INTO tz FROM public.families f WHERE f.id = NEW.family_id;
  tz := coalesce(tz, 'America/Los_Angeles');
  NEW.alert_at := app.task_alert_at(NEW.due_at, NEW.alert, tz);
  NEW.alert2_at := app.task_alert_at(NEW.due_at, NEW.alert2, tz);
  IF TG_OP = 'INSERT' THEN
    NEW.alert_sent_at := NULL; NEW.alert2_sent_at := NULL;
  ELSE
    IF NEW.alert_at IS DISTINCT FROM OLD.alert_at THEN NEW.alert_sent_at := NULL; END IF;
    IF NEW.alert2_at IS DISTINCT FROM OLD.alert2_at THEN NEW.alert2_sent_at := NULL; END IF;
  END IF;
  RETURN NEW;
END
$$;--> statement-breakpoint
CREATE TRIGGER tasks_alert_times BEFORE INSERT OR UPDATE OF due_at, alert, alert2, family_id
  ON public.tasks FOR EACH ROW EXECUTE FUNCTION app.tasks_alert_times();--> statement-breakpoint
-- Cron claim: marks and returns every alert due now (fire time in (now - window, now]) that hasn't been sent,
-- on an open task, whose recipient (assignee, else creator) is still a member, has alerts on and has a push device.
-- One UPDATE per slot = atomic, so overlapping/retried cron runs send each alert at most once. Deleted tasks are
-- gone; completed tasks are skipped. Alerts older than the window are never sent (no stale catch-up storm).
-- Only callable with no app.user_id set (the cron's system transaction), never from a signed-in request.
CREATE FUNCTION app.claim_task_alerts(p_now timestamptz, p_window interval)
RETURNS TABLE (task_id uuid, family_id uuid, user_id text, title text, due_at timestamptz, time_zone text, slot smallint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public
AS $$
BEGIN
  IF app.current_user_id() IS NOT NULL THEN RETURN; END IF;
  RETURN QUERY
    UPDATE public.tasks t SET alert_sent_at = p_now
      FROM public.families f
     WHERE f.id = t.family_id
       AND t.alert_sent_at IS NULL AND t.completed_at IS NULL
       AND t.alert_at <= p_now AND t.alert_at > p_now - p_window
       AND EXISTS (SELECT 1 FROM public.family_members m
                    WHERE m.family_id = t.family_id AND m.user_id = coalesce(t.assignee_id, t.created_by) AND m.task_alerts_enabled)
       AND EXISTS (SELECT 1 FROM public.push_subscriptions s
                    WHERE s.family_id = t.family_id AND s.user_id = coalesce(t.assignee_id, t.created_by))
    RETURNING t.id, t.family_id, coalesce(t.assignee_id, t.created_by), t.title, t.due_at, f.timezone, 1::smallint;
  RETURN QUERY
    UPDATE public.tasks t SET alert2_sent_at = p_now
      FROM public.families f
     WHERE f.id = t.family_id
       AND t.alert2_sent_at IS NULL AND t.completed_at IS NULL
       AND t.alert2_at <= p_now AND t.alert2_at > p_now - p_window
       AND EXISTS (SELECT 1 FROM public.family_members m
                    WHERE m.family_id = t.family_id AND m.user_id = coalesce(t.assignee_id, t.created_by) AND m.task_alerts_enabled)
       AND EXISTS (SELECT 1 FROM public.push_subscriptions s
                    WHERE s.family_id = t.family_id AND s.user_id = coalesce(t.assignee_id, t.created_by))
    RETURNING t.id, t.family_id, coalesce(t.assignee_id, t.created_by), t.title, t.due_at, f.timezone, 2::smallint;
END
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.task_alert_at(timestamptz, text, text), app.tasks_alert_times(), app.claim_task_alerts(timestamptz, interval) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.task_alert_at(timestamptz, text, text), app.claim_task_alerts(timestamptz, interval) TO app_rw;
