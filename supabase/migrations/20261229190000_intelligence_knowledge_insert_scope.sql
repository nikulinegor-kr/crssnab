-- Keep existing administrator and author checks, also require active AI knowledge access.
CREATE POLICY intelligence_knowledge_insert_scope
  ON public.ai_intelligence_knowledge AS RESTRICTIVE
  FOR INSERT TO authenticated
  WITH CHECK (public.intelligence_current_user_allowed(organization_id, 'knowledge'));
