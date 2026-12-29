-- The caller identity is always auth.uid(); no caller-supplied user ID.
CREATE FUNCTION public.intelligence_current_user_allowed(p_org uuid,p_domain text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT auth.uid() IS NOT NULL AND public.user_has_org_access(auth.uid(),p_org)
    AND public.user_has_permission(auth.uid(),p_org,'ai.use')
    AND NOT EXISTS (SELECT 1 FROM public.user_permissions u WHERE u.user_id=auth.uid()
      AND u.organization_id=p_org AND u.permission_key='ai' AND NOT u.allowed)
    AND (p_domain IS NULL OR public.intelligence_domain_allowed(p_org,auth.uid(),p_domain))
$$;
REVOKE ALL ON FUNCTION public.intelligence_current_user_allowed(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.intelligence_current_user_allowed(uuid,text) TO authenticated,service_role;

CREATE POLICY intelligence_knowledge_scope ON public.ai_intelligence_knowledge AS RESTRICTIVE
  FOR SELECT TO authenticated
  USING (public.intelligence_current_user_allowed(organization_id,'knowledge'));

CREATE POLICY intelligence_conversation_ai_scope ON public.ai_conversations AS RESTRICTIVE
  FOR ALL TO authenticated
  USING (public.intelligence_current_user_allowed(organization_id,NULL)
    AND (request_id IS NULL OR (
      public.user_has_permission(auth.uid(),organization_id,'crm.requests')
      AND NOT EXISTS (SELECT 1 FROM public.user_permissions u WHERE u.user_id=auth.uid()
        AND u.organization_id=ai_conversations.organization_id AND u.permission_key='crm' AND NOT u.allowed)
    )))
  WITH CHECK (public.intelligence_current_user_allowed(organization_id,NULL)
    AND (request_id IS NULL OR (
      public.user_has_permission(auth.uid(),organization_id,'crm.requests')
      AND NOT EXISTS (SELECT 1 FROM public.user_permissions u WHERE u.user_id=auth.uid()
        AND u.organization_id=ai_conversations.organization_id AND u.permission_key='crm' AND NOT u.allowed)
    )));
