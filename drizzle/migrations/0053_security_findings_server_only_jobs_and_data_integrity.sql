-- 1. Server-only helper functions (called by definer triggers, cron and service-role code only)
REVOKE EXECUTE ON FUNCTION public.build_request_message(public.requests) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.build_request_message(public.requests) TO service_role;
REVOKE EXECUTE ON FUNCTION public.build_incoming_message(public.requests) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.build_incoming_message(public.requests) TO service_role;
REVOKE EXECUTE ON FUNCTION public.build_assigned_message_v2(public.requests) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.build_assigned_message_v2(public.requests) TO service_role;
REVOKE EXECUTE ON FUNCTION public.cleanup_notification_dedup() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_notification_dedup() TO service_role;
REVOKE EXECUTE ON FUNCTION public.cleanup_notification_queue() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_notification_queue() TO service_role;
REVOKE EXECUTE ON FUNCTION public.check_request_deadlines() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_request_deadlines() TO service_role;

-- 2. can_use_trust_letters: a signed-in caller may only ask about themselves
CREATE OR REPLACE FUNCTION public.can_use_trust_letters(_user uuid, _org uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT (_user = auth.uid() OR COALESCE(auth.role(), '') NOT IN ('authenticated', 'anon'))
    AND public.user_has_permission(_user, _org, 'crm.trust_letters')
    AND (public.user_is_org_admin(_user, _org)
         OR NOT EXISTS (SELECT 1 FROM public.user_permissions
                        WHERE user_id = _user AND organization_id = _org AND permission_key = 'crm' AND NOT allowed))
$function$;
REVOKE EXECUTE ON FUNCTION public.can_use_trust_letters(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_use_trust_letters(uuid, uuid) TO authenticated, service_role;

-- 3. filter_element_stock: only for members of the filter's organization
CREATE OR REPLACE FUNCTION public.filter_element_stock(_id uuid)
RETURNS numeric
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT COALESCE(SUM(
    CASE m.type
      WHEN 'IN' THEN m.quantity
      WHEN 'RETURN' THEN m.quantity
      WHEN 'ADJUST' THEN m.quantity
      WHEN 'WRITE_OFF' THEN -m.quantity
      ELSE 0
    END
  ), 0)
  FROM public.filter_element_movements m
  JOIN public.filter_elements fe ON fe.id = m.filter_element_id
  WHERE m.filter_element_id = _id
    AND (COALESCE(auth.role(), '') NOT IN ('authenticated', 'anon')
         OR public.user_has_org_access(auth.uid(), fe.organization_id));
$function$;
REVOKE EXECUTE ON FUNCTION public.filter_element_stock(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.filter_element_stock(uuid) TO authenticated, service_role;

-- 4. Author of a row is set by the server and never changes for app users
CREATE OR REPLACE FUNCTION public.pin_row_author()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.created_by := auth.uid();
  ELSE
    NEW.created_by := OLD.created_by;
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.pin_row_author() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS agent_report_data_pin_author ON public.agent_report_data;
CREATE TRIGGER agent_report_data_pin_author BEFORE INSERT OR UPDATE ON public.agent_report_data
  FOR EACH ROW EXECUTE FUNCTION public.pin_row_author();
DROP TRIGGER IF EXISTS agent_report_uu_data_pin_author ON public.agent_report_uu_data;
CREATE TRIGGER agent_report_uu_data_pin_author BEFORE INSERT OR UPDATE ON public.agent_report_uu_data
  FOR EACH ROW EXECUTE FUNCTION public.pin_row_author();
DROP TRIGGER IF EXISTS procurements_pin_author ON public.procurements;
CREATE TRIGGER procurements_pin_author BEFORE INSERT OR UPDATE ON public.procurements
  FOR EACH ROW EXECUTE FUNCTION public.pin_row_author();

-- 5. Procurement totals are always derived from the items
CREATE OR REPLACE FUNCTION public.procurement_set_total()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  NEW.total_amount := COALESCE(
    (SELECT SUM(COALESCE(i.qty, 0) * COALESCE(i.price, 0)) FROM public.procurement_items i WHERE i.procurement_id = NEW.id), 0);
  RETURN NEW;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.procurement_set_total() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS procurements_set_total ON public.procurements;
CREATE TRIGGER procurements_set_total BEFORE INSERT OR UPDATE ON public.procurements
  FOR EACH ROW EXECUTE FUNCTION public.procurement_set_total();

CREATE OR REPLACE FUNCTION public.procurement_item_set_total()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
BEGIN
  NEW.total := COALESCE(NEW.qty, 0) * COALESCE(NEW.price, 0);
  RETURN NEW;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.procurement_item_set_total() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS procurement_items_set_total ON public.procurement_items;
CREATE TRIGGER procurement_items_set_total BEFORE INSERT OR UPDATE ON public.procurement_items
  FOR EACH ROW EXECUTE FUNCTION public.procurement_item_set_total();

CREATE OR REPLACE FUNCTION public.procurement_items_refresh_total()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  -- The BEFORE trigger on procurements recomputes the amount from the items.
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    UPDATE public.procurements SET total_amount = total_amount WHERE id = OLD.procurement_id;
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    UPDATE public.procurements SET total_amount = total_amount WHERE id = NEW.procurement_id;
  END IF;
  RETURN NULL;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.procurement_items_refresh_total() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS procurement_items_refresh_total ON public.procurement_items;
CREATE TRIGGER procurement_items_refresh_total AFTER INSERT OR UPDATE OR DELETE ON public.procurement_items
  FOR EACH ROW EXECUTE FUNCTION public.procurement_items_refresh_total();

-- 6. AI analytics reports: organization and author cannot be reassigned
CREATE OR REPLACE FUNCTION public.pin_report_scope()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    NEW.organization_id := OLD.organization_id;
    NEW.created_by := OLD.created_by;
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.pin_report_scope() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS ai_analytics_reports_pin_scope ON public.ai_analytics_reports;
CREATE TRIGGER ai_analytics_reports_pin_scope BEFORE UPDATE ON public.ai_analytics_reports
  FOR EACH ROW EXECUTE FUNCTION public.pin_report_scope();

DROP POLICY IF EXISTS "Authors or admins can update AI analytics reports" ON public.ai_analytics_reports;
CREATE POLICY "Authors or admins can update AI analytics reports"
ON public.ai_analytics_reports FOR UPDATE TO authenticated
USING (
  (created_by = auth.uid() AND public.user_has_org_access(auth.uid(), organization_id))
  OR public.user_is_org_admin(auth.uid(), organization_id)
)
WITH CHECK (
  (created_by = auth.uid() AND public.user_has_org_access(auth.uid(), organization_id))
  OR public.user_is_org_admin(auth.uid(), organization_id)
);

-- 7. Agent report (UU) rows feed the pay calculation: only people with access to "Отчёты" may change them
DROP POLICY IF EXISTS "Users can insert org report rows" ON public.agent_report_uu_rows;
DROP POLICY IF EXISTS "Users can update org report rows" ON public.agent_report_uu_rows;
DROP POLICY IF EXISTS "Users can delete org report rows" ON public.agent_report_uu_rows;
CREATE POLICY "Report editors can insert UU report rows"
ON public.agent_report_uu_rows FOR INSERT TO authenticated
WITH CHECK (EXISTS (
  SELECT 1 FROM public.agent_report_uu_data d
  WHERE d.id = agent_report_uu_rows.report_id
    AND public.user_has_permission(auth.uid(), d.organization_id, 'analytics.reports')
));
CREATE POLICY "Report editors can update UU report rows"
ON public.agent_report_uu_rows FOR UPDATE TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.agent_report_uu_data d
  WHERE d.id = agent_report_uu_rows.report_id
    AND public.user_has_permission(auth.uid(), d.organization_id, 'analytics.reports')
))
WITH CHECK (EXISTS (
  SELECT 1 FROM public.agent_report_uu_data d
  WHERE d.id = agent_report_uu_rows.report_id
    AND public.user_has_permission(auth.uid(), d.organization_id, 'analytics.reports')
));
CREATE POLICY "Report editors can delete UU report rows"
ON public.agent_report_uu_rows FOR DELETE TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.agent_report_uu_data d
  WHERE d.id = agent_report_uu_rows.report_id
    AND public.user_has_permission(auth.uid(), d.organization_id, 'analytics.reports')
));

-- 8. Filter/equipment links stay inside one organization
DROP POLICY IF EXISTS "Org members can access filter_element_equipment" ON public.filter_element_equipment;
CREATE POLICY "Org members can access filter_element_equipment"
ON public.filter_element_equipment FOR ALL TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.filter_elements fe
  WHERE fe.id = filter_element_equipment.filter_element_id
    AND public.user_has_org_access(auth.uid(), fe.organization_id)
))
WITH CHECK (EXISTS (
  SELECT 1 FROM public.filter_elements fe
  JOIN public.equipment e ON e.organization_id = fe.organization_id
  WHERE fe.id = filter_element_equipment.filter_element_id
    AND e.id = filter_element_equipment.equipment_id
    AND public.user_has_org_access(auth.uid(), fe.organization_id)
));

-- 9. Material statement rows: the purchase link is written only by the purchase-creation routine
CREATE OR REPLACE FUNCTION public.guard_material_item_purchase_link()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.procurement_request_id IS NOT NULL THEN
      RAISE EXCEPTION 'Связь позиции с закупкой создаётся только при создании закупки' USING ERRCODE = '42501';
    END IF;
  ELSIF NEW.procurement_request_id IS DISTINCT FROM OLD.procurement_request_id THEN
    RAISE EXCEPTION 'Связь позиции с закупкой создаётся только при создании закупки' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.guard_material_item_purchase_link() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS material_statement_items_guard_purchase_link ON public.material_statement_items;
CREATE TRIGGER material_statement_items_guard_purchase_link BEFORE INSERT OR UPDATE ON public.material_statement_items
  FOR EACH ROW EXECUTE FUNCTION public.guard_material_item_purchase_link();

-- 10. Subscriptions are changed by the server only; admins keep read access
DROP POLICY IF EXISTS "Org admins can manage subscriptions" ON public.subscriptions;

-- 11. Sold deadstock rows are closed for non-admins
CREATE OR REPLACE FUNCTION public.guard_sold_filter_deadstock()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;
  IF OLD.status = 'sold' AND NOT public.user_is_org_admin(auth.uid(), OLD.organization_id) THEN
    RAISE EXCEPTION 'Проданную позицию может изменить только администратор' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.guard_sold_filter_deadstock() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS filter_element_deadstock_guard_sold ON public.filter_element_deadstock;
CREATE TRIGGER filter_element_deadstock_guard_sold BEFORE UPDATE ON public.filter_element_deadstock
  FOR EACH ROW EXECUTE FUNCTION public.guard_sold_filter_deadstock();

-- 12. Request files: only active members
DROP POLICY IF EXISTS "Org members can view request documents" ON storage.objects;
CREATE POLICY "Org members can view request documents" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'request-documents' AND EXISTS (
  SELECT 1 FROM public.requests r JOIN public.user_organizations uo ON uo.organization_id = r.organization_id
  WHERE uo.user_id = auth.uid() AND uo.is_active
    AND (r.document_url LIKE ('%' || objects.name)
      OR EXISTS (SELECT 1 FROM unnest(COALESCE(r.document_urls, ARRAY[]::text[])) u(u) WHERE u.u LIKE ('%' || objects.name))
      OR r.request_number = (storage.foldername(objects.name))[1])
));
DROP POLICY IF EXISTS "Org members can delete request documents" ON storage.objects;
CREATE POLICY "Org members can delete request documents" ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'request-documents' AND EXISTS (
  SELECT 1 FROM public.requests r JOIN public.user_organizations uo ON uo.organization_id = r.organization_id
  WHERE uo.user_id = auth.uid() AND uo.is_active
    AND (r.document_url LIKE ('%' || objects.name)
      OR EXISTS (SELECT 1 FROM unnest(COALESCE(r.document_urls, ARRAY[]::text[])) u(u) WHERE u.u LIKE ('%' || objects.name))
      OR r.request_number = (storage.foldername(objects.name))[1])
));
DROP POLICY IF EXISTS "Org members can update request documents" ON storage.objects;
CREATE POLICY "Org members can update request documents" ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'request-documents' AND EXISTS (
  SELECT 1 FROM public.requests r JOIN public.user_organizations uo ON uo.organization_id = r.organization_id
  WHERE uo.user_id = auth.uid() AND uo.is_active
    AND r.request_number = (storage.foldername(objects.name))[1]
));
DROP POLICY IF EXISTS "Org members can upload request documents" ON storage.objects;
CREATE POLICY "Org members can upload request documents" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'request-documents' AND EXISTS (
  SELECT 1 FROM public.requests r JOIN public.user_organizations uo ON uo.organization_id = r.organization_id
  WHERE uo.user_id = auth.uid() AND uo.is_active
    AND (r.request_number = (storage.foldername(objects.name))[1]
      OR r.id::text = SUBSTRING(objects.name FROM 1 FOR 36))
));
DROP POLICY IF EXISTS "Org members can view request photos" ON storage.objects;
CREATE POLICY "Org members can view request photos" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'request-photos' AND EXISTS (
  SELECT 1 FROM public.requests r JOIN public.user_organizations uo ON uo.organization_id = r.organization_id
  WHERE uo.user_id = auth.uid() AND uo.is_active
    AND (r.photo_url LIKE ('%' || objects.name)
      OR EXISTS (SELECT 1 FROM unnest(COALESCE(r.photo_urls, ARRAY[]::text[])) u(u) WHERE u.u LIKE ('%' || objects.name))
      OR r.request_number = (storage.foldername(objects.name))[1])
));
DROP POLICY IF EXISTS "Org members can delete request photos" ON storage.objects;
CREATE POLICY "Org members can delete request photos" ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'request-photos' AND EXISTS (
  SELECT 1 FROM public.requests r JOIN public.user_organizations uo ON uo.organization_id = r.organization_id
  WHERE uo.user_id = auth.uid() AND uo.is_active
    AND (r.photo_url LIKE ('%' || objects.name)
      OR EXISTS (SELECT 1 FROM unnest(COALESCE(r.photo_urls, ARRAY[]::text[])) u(u) WHERE u.u LIKE ('%' || objects.name))
      OR r.request_number = (storage.foldername(objects.name))[1])
));
DROP POLICY IF EXISTS "Org members can update request photos" ON storage.objects;
CREATE POLICY "Org members can update request photos" ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'request-photos' AND EXISTS (
  SELECT 1 FROM public.requests r JOIN public.user_organizations uo ON uo.organization_id = r.organization_id
  WHERE uo.user_id = auth.uid() AND uo.is_active
    AND r.request_number = (storage.foldername(objects.name))[1]
));
DROP POLICY IF EXISTS "Org members can upload request photos" ON storage.objects;
CREATE POLICY "Org members can upload request photos" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'request-photos' AND EXISTS (
  SELECT 1 FROM public.requests r JOIN public.user_organizations uo ON uo.organization_id = r.organization_id
  WHERE uo.user_id = auth.uid() AND uo.is_active
    AND (r.request_number = (storage.foldername(objects.name))[1]
      OR r.id::text = SUBSTRING(objects.name FROM 1 FOR 36))
));

-- 13. Scheduled jobs prove themselves with the private hook secret (schedules unchanged)
SELECT cron.alter_job(
  job_id := (SELECT jobid FROM cron.job WHERE jobname = 'check-deadline-reminders-daily'),
  command := $cmd$
  SELECT net.http_post(
    url := 'https://cfdwsdydbtwaljnidirf.supabase.co/functions/v1/check-deadline-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNmZHdzZHlkYnR3YWxqbmlkaXJmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjMxMTUyODQsImV4cCI6MjA3ODY5MTI4NH0.X1sxAnlQxCavvn9B6yx1HR50MOtidM_F1P2NLk-2Bn4',
      'x-cron-hook', (SELECT value FROM app_private.config WHERE key = 'apns_hook_secret')
    ),
    body := jsonb_build_object('source', 'cron')
  ) AS request_id;
  $cmd$
);
SELECT cron.alter_job(
  job_id := (SELECT jobid FROM cron.job WHERE jobname = 'resend-delivery-reminder-hourly'),
  command := $cmd$
  SELECT net.http_post(
    url := 'https://cfdwsdydbtwaljnidirf.supabase.co/functions/v1/resend-delivery-reminder',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNmZHdzZHlkYnR3YWxqbmlkaXJmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjMxMTUyODQsImV4cCI6MjA3ODY5MTI4NH0.X1sxAnlQxCavvn9B6yx1HR50MOtidM_F1P2NLk-2Bn4',
      'x-cron-hook', (SELECT value FROM app_private.config WHERE key = 'apns_hook_secret')
    ),
    body := jsonb_build_object('time', now())
  ) AS request_id;
  $cmd$
);
SELECT cron.alter_job(
  job_id := (SELECT jobid FROM cron.job WHERE jobname = 'notification-health-every-hour'),
  command := $cmd$
  SELECT net.http_post(
    url := 'https://cfdwsdydbtwaljnidirf.supabase.co/functions/v1/notification-health',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNmZHdzZHlkYnR3YWxqbmlkaXJmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjMxMTUyODQsImV4cCI6MjA3ODY5MTI4NH0.X1sxAnlQxCavvn9B6yx1HR50MOtidM_F1P2NLk-2Bn4',
      'x-cron-hook', (SELECT value FROM app_private.config WHERE key = 'apns_hook_secret')
    ),
    body := '{}'::jsonb
  );
  $cmd$
);