-- Preserve archive-only access. A permissive row policy alone cannot limit columns.
CREATE FUNCTION public.guard_crss_request_update() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF current_user IN ('authenticated','anon') THEN
    IF NEW.organization_id IS DISTINCT FROM OLD.organization_id OR
       (NOT coalesce(public.user_can_edit_requests(auth.uid(), OLD.organization_id), false)
        AND (to_jsonb(NEW) - 'archived' - 'updated_at') IS DISTINCT FROM
            (to_jsonb(OLD) - 'archived' - 'updated_at')) THEN
      RAISE insufficient_privilege USING MESSAGE='Request edit not allowed';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER aa_guard_crss_request_update BEFORE UPDATE ON public.requests
FOR EACH ROW EXECUTE FUNCTION public.guard_crss_request_update();

CREATE POLICY planner_insert_requires_manager ON public.planner_tasks
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.user_can_manage_tasks(auth.uid(), organization_id)
    AND (created_by IS NULL OR created_by = auth.uid()));

CREATE POLICY agent_uu_own_author ON public.agent_report_uu_data
  AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid());

CREATE FUNCTION public.guard_crss_report_author() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF current_user IN ('authenticated','anon') AND
    (NEW.created_by IS DISTINCT FROM OLD.created_by OR
     NEW.organization_id IS DISTINCT FROM OLD.organization_id) THEN
    RAISE insufficient_privilege USING MESSAGE='Report identity cannot be changed';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_crss_report_author BEFORE UPDATE ON public.agent_report_uu_data
FOR EACH ROW EXECUTE FUNCTION public.guard_crss_report_author();

CREATE POLICY filter_equipment_same_org ON public.filter_element_equipment
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.filter_elements fe JOIN public.equipment eq
    ON eq.organization_id = fe.organization_id
    WHERE fe.id = filter_element_equipment.filter_element_id AND eq.id = filter_element_equipment.equipment_id
      AND public.user_has_org_access(auth.uid(), fe.organization_id)));

-- Only server functions and trusted triggers enqueue outbound messages.
REVOKE EXECUTE ON FUNCTION public.enqueue_notification(uuid,text,text,text,text,jsonb,text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_notification(uuid,text,text,text,text,jsonb,text)
  TO service_role;

-- Match the existing analytics.reports route including explicit parent denial.
CREATE FUNCTION public.crss_report_access(org uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.user_has_org_access(auth.uid(),org) AND
    (public.user_is_org_admin(auth.uid(),org) OR
      (public.user_has_permission(auth.uid(),org,'analytics.reports') AND NOT EXISTS (
        SELECT FROM public.user_permissions p WHERE p.user_id=auth.uid()
          AND p.organization_id=org AND p.permission_key='analytics' AND NOT p.allowed)))
$$;
REVOKE EXECUTE ON FUNCTION public.crss_report_access(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crss_report_access(uuid) TO authenticated, service_role;
CREATE POLICY uu_reports_access ON public.agent_report_uu_data AS RESTRICTIVE
  FOR ALL TO authenticated USING (public.crss_report_access(organization_id));
CREATE POLICY uu_report_rows_access ON public.agent_report_uu_rows AS RESTRICTIVE
  FOR ALL TO authenticated USING (EXISTS (
    SELECT FROM public.agent_report_uu_data d WHERE d.id=agent_report_uu_rows.report_id
      AND public.crss_report_access(d.organization_id)));

CREATE POLICY procurement_author ON public.procurements AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (created_by=auth.uid() AND public.user_can_edit_requests(auth.uid(),organization_id));
CREATE POLICY procurement_edit ON public.procurements AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.user_can_edit_requests(auth.uid(),organization_id));
CREATE TRIGGER guard_procurement_author BEFORE UPDATE ON public.procurements
  FOR EACH ROW EXECUTE FUNCTION public.guard_crss_report_author();

CREATE POLICY procurement_item_insert ON public.procurement_items AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT FROM public.procurements p WHERE p.id=procurement_items.procurement_id
    AND public.user_can_edit_requests(auth.uid(),p.organization_id)
    AND (procurement_items.request_id IS NULL OR EXISTS (SELECT FROM public.requests r
      WHERE r.id=procurement_items.request_id AND r.organization_id=p.organization_id))));
CREATE POLICY procurement_item_update ON public.procurement_items AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (EXISTS (SELECT FROM public.procurements p WHERE p.id=procurement_items.procurement_id
    AND public.user_can_edit_requests(auth.uid(),p.organization_id)))
  WITH CHECK (EXISTS (SELECT FROM public.procurements p WHERE p.id=procurement_items.procurement_id
    AND public.user_can_edit_requests(auth.uid(),p.organization_id)
    AND (procurement_items.request_id IS NULL OR EXISTS (SELECT FROM public.requests r
      WHERE r.id=procurement_items.request_id AND r.organization_id=p.organization_id))));
CREATE POLICY procurement_item_delete ON public.procurement_items AS RESTRICTIVE FOR DELETE TO authenticated
  USING (EXISTS (SELECT FROM public.procurements p WHERE p.id=procurement_items.procurement_id
    AND public.user_can_edit_requests(auth.uid(),p.organization_id)));
