-- Access is opt-in for employees. Organization owners and admins retain access.
CREATE OR REPLACE FUNCTION public.intelligence_domain_allowed(p_org uuid,p_user uuid,p_domain text)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT p_domain IN ('executive','procurement','finance','materials','logistics','international','documents','crm','knowledge')
    AND public.user_has_org_access(p_user,p_org)
    AND public.user_has_permission(p_user,p_org,'ai.use')
    AND NOT EXISTS (SELECT 1 FROM public.user_permissions u WHERE u.user_id=p_user
      AND u.organization_id=p_org AND u.permission_key='ai' AND NOT u.allowed)
    AND coalesce(
      (SELECT a.allowed FROM public.ai_intelligence_access a
        WHERE a.organization_id=p_org AND a.user_id=p_user AND a.domain=p_domain), true)
$$;
REVOKE ALL ON FUNCTION public.intelligence_domain_allowed(uuid,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.intelligence_domain_allowed(uuid,uuid,text) TO service_role;
