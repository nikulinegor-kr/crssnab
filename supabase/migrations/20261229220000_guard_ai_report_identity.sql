-- Keep report ownership immutable for API clients. The trusted auth FK can
-- still null created_by when an account is removed.
REVOKE UPDATE ON public.ai_analytics_reports FROM PUBLIC, anon, authenticated;
REVOKE UPDATE (id, organization_id, created_by, created_at)
  ON public.ai_analytics_reports FROM PUBLIC, anon, authenticated;
GRANT UPDATE (period_from, period_to, summary, content, model)
  ON public.ai_analytics_reports TO authenticated;

CREATE POLICY ai_report_update_active_member ON public.ai_analytics_reports
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.user_has_org_access(auth.uid(), organization_id))
  WITH CHECK (public.user_has_org_access(auth.uid(), organization_id));

CREATE POLICY ai_report_delete_active_member ON public.ai_analytics_reports
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING (public.user_has_org_access(auth.uid(), organization_id));
