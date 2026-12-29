-- Org-wide request reads are a server-side right, not a menu setting:
-- owners/admins always; editors only with a granted section that shows the whole registry.
CREATE OR REPLACE FUNCTION public.user_can_read_org_requests(_user_id uuid, _org_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT _user_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.user_organizations uo
    WHERE uo.user_id = _user_id AND uo.organization_id = _org_id AND uo.is_active
      AND (
        uo.role IN ('owner', 'admin')
        OR (uo.role = 'editor' AND EXISTS (
          SELECT 1 FROM public.user_permissions p
          WHERE p.user_id = _user_id AND p.organization_id = _org_id AND p.allowed
            AND p.permission_key IN ('crm.requests', 'analytics.dashboard', 'analytics.executive', 'analytics.reports')
            AND NOT EXISTS (
              SELECT 1 FROM public.user_permissions pp
              WHERE pp.user_id = _user_id AND pp.organization_id = _org_id
                AND pp.permission_key = split_part(p.permission_key, '.', 1)
                AND pp.allowed = false
            )
        ))
      )
  )
$$;

REVOKE ALL ON FUNCTION public.user_can_read_org_requests(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.user_can_read_org_requests(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.user_can_view_request(_user_id uuid, _org_id uuid, _applicant_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT public.user_can_read_org_requests(_user_id, _org_id)
  OR COALESCE(_applicant_user_id = _user_id AND public.user_has_org_access(_user_id, _org_id), false)
$$;

DROP POLICY IF EXISTS "Users can view org requests" ON public.requests;
CREATE POLICY "Users can view org requests" ON public.requests
FOR SELECT TO authenticated
USING (
  public.user_can_read_org_requests(auth.uid(), organization_id)
  OR (
    public.user_has_org_access(auth.uid(), organization_id)
    AND (
      applicant_user_id = auth.uid()
      OR created_by = auth.uid()
      OR client_id IN (SELECT clients.id FROM public.clients WHERE clients.user_id = auth.uid())
    )
  )
);
