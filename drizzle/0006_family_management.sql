-- 0006 family management: owner-only family rename and member removal, enforced in RLS.
-- Compatible with the current prod app if applied first: it never renames families or deletes members,
-- and members_update_self (own name/color) is unchanged.
CREATE OR REPLACE FUNCTION app.is_family_owner(fid uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.family_members m
    WHERE m.family_id = fid AND m.user_id = app.current_user_id() AND m.role = 'owner'
  )
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.is_family_owner(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.is_family_owner(uuid) TO app_rw;--> statement-breakpoint
-- Was: any member could update name/timezone. Now: owner only.
DROP POLICY IF EXISTS families_update ON public.families;--> statement-breakpoint
CREATE POLICY families_update_owner ON public.families FOR UPDATE TO app_rw
  USING (app.is_family_owner(id)) WITH CHECK (app.is_family_owner(id));--> statement-breakpoint
-- Owner removes other members (never themselves). Their assigned tasks become Together via
-- tasks_assignee_fk ON DELETE SET NULL (assignee_id).
GRANT DELETE ON public.family_members TO app_rw;--> statement-breakpoint
CREATE POLICY members_delete_by_owner ON public.family_members FOR DELETE TO app_rw
  USING (app.is_family_owner(family_id) AND user_id <> app.current_user_id() AND role <> 'owner');
