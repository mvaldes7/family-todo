-- Restricted runtime role, family-membership helper, RLS on family tables, create_family / accept_invite.
-- The app must connect as app_rw (APP_RW_URL). The owner role bypasses RLS and is for migrations only.
-- app_rw is created NOLOGIN here; LOGIN + password are set out-of-band (never in git).

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rw') THEN
    CREATE ROLE app_rw NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END
$$;

CREATE SCHEMA IF NOT EXISTS app;
REVOKE ALL ON SCHEMA app FROM PUBLIC;
GRANT USAGE ON SCHEMA app TO app_rw;
GRANT USAGE ON SCHEMA public TO app_rw;

-- Current user id for this transaction, set by the data layer via set_config('app.user_id', id, true).
CREATE OR REPLACE FUNCTION app.current_user_id() RETURNS text
LANGUAGE sql STABLE
AS $$ SELECT nullif(current_setting('app.user_id', true), '') $$;

-- SECURITY DEFINER so policies on family_members can call it without recursing into RLS.
CREATE OR REPLACE FUNCTION app.is_family_member(fid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.family_members m
    WHERE m.family_id = fid AND m.user_id = app.current_user_id()
  )
$$;

-- Better Auth tables: plain DML for the app (no family data; scoped by the auth library).
GRANT SELECT, INSERT, UPDATE, DELETE ON public."user", public.session, public.account, public.verification TO app_rw;

-- Family tables: RLS on, minimal grants.
ALTER TABLE public.families ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invites ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.families TO app_rw;
GRANT UPDATE (name, timezone) ON public.families TO app_rw;
GRANT SELECT ON public.family_members TO app_rw;
GRANT UPDATE (display_name, color) ON public.family_members TO app_rw;
GRANT SELECT, DELETE ON public.invites TO app_rw;
GRANT INSERT (family_id, token_hash, created_by, expires_at) ON public.invites TO app_rw;

CREATE POLICY families_select ON public.families FOR SELECT TO app_rw
  USING (app.is_family_member(id));
CREATE POLICY families_update ON public.families FOR UPDATE TO app_rw
  USING (app.is_family_member(id)) WITH CHECK (app.is_family_member(id));

CREATE POLICY members_select ON public.family_members FOR SELECT TO app_rw
  USING (app.is_family_member(family_id));
CREATE POLICY members_update_self ON public.family_members FOR UPDATE TO app_rw
  USING (user_id = app.current_user_id()) WITH CHECK (user_id = app.current_user_id());

CREATE POLICY invites_select ON public.invites FOR SELECT TO app_rw
  USING (app.is_family_member(family_id));
CREATE POLICY invites_insert ON public.invites FOR INSERT TO app_rw
  WITH CHECK (app.is_family_member(family_id) AND created_by = app.current_user_id()
              AND expires_at <= now() + interval '7 days');
CREATE POLICY invites_delete ON public.invites FOR DELETE TO app_rw
  USING (app.is_family_member(family_id) AND used_at IS NULL);

-- Create a family and make the caller its owner (members can't be inserted directly).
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
  RETURN fid;
END
$$;

-- Redeem an invite link token: single use, unexpired, caller not already in a family.
CREATE OR REPLACE FUNCTION app.accept_invite(p_token text, p_display_name text, p_color text) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, public
AS $$
DECLARE
  uid text := app.current_user_id();
  inv public.invites%ROWTYPE;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501'; END IF;
  SELECT * INTO inv FROM public.invites
    WHERE token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
    FOR UPDATE;
  IF NOT FOUND OR inv.used_at IS NOT NULL OR inv.expires_at <= now() THEN
    RAISE EXCEPTION 'invite invalid, used, or expired' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.family_members (family_id, user_id, display_name, color, role)
    VALUES (inv.family_id, uid, p_display_name, p_color, 'member');
  UPDATE public.invites SET used_by = uid, used_at = now() WHERE id = inv.id;
  RETURN inv.family_id;
END
$$;

REVOKE ALL ON FUNCTION app.current_user_id(), app.is_family_member(uuid),
  app.create_family(text, text, text), app.accept_invite(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.current_user_id(), app.is_family_member(uuid),
  app.create_family(text, text, text), app.accept_invite(text, text, text) TO app_rw;
