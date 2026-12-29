-- 1. requests: no member-wide UPDATE
DROP POLICY IF EXISTS "Users can archive organization requests" ON public.requests;
DROP POLICY IF EXISTS "Users can update organization requests" ON public.requests;
CREATE POLICY "Editors and authors can update organization requests"
ON public.requests FOR UPDATE TO authenticated
USING (
  public.user_can_edit_requests(auth.uid(), organization_id)
  OR (created_by = auth.uid() AND public.user_has_org_access(auth.uid(), organization_id))
)
WITH CHECK (
  public.user_can_edit_requests(auth.uid(), organization_id)
  OR (created_by = auth.uid() AND public.user_has_org_access(auth.uid(), organization_id))
);

-- 2. planner_tasks: creation only for task managers
DROP POLICY IF EXISTS "Org members insert planner tasks" ON public.planner_tasks;
CREATE POLICY "Task managers insert planner tasks"
ON public.planner_tasks FOR INSERT TO authenticated
WITH CHECK (public.user_can_manage_tasks(auth.uid(), organization_id));

-- 3. enqueue_notification: server-side only
REVOKE EXECUTE ON FUNCTION public.enqueue_notification(uuid, text, text, text, text, jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_notification(uuid, text, text, text, text, jsonb, text) TO service_role;

-- 4. build_assigned_message_by_id: server-side only
REVOKE EXECUTE ON FUNCTION public.build_assigned_message_by_id(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.build_assigned_message_by_id(uuid) TO service_role;

-- 5. build_request_message_by_id: only for callers who can view the request
CREATE OR REPLACE FUNCTION public.build_request_message_by_id(_request_id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  r public.requests;
BEGIN
  SELECT * INTO r FROM public.requests WHERE id = _request_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND NOT COALESCE(public.user_can_view_request(auth.uid(), r.organization_id, r.applicant_user_id), false) THEN
    RETURN NULL;
  END IF;
  RETURN public.build_request_message(r);
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.build_request_message_by_id(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.build_request_message_by_id(uuid) TO authenticated, service_role;

-- 6. daily shipment check: scheduler proves itself with the private hook secret (schedule unchanged)
SELECT cron.alter_job(
  job_id := (SELECT jobid FROM cron.job WHERE jobname = 'tg-shipment-notifications-daily'),
  command := $cmd$
  SELECT net.http_post(
    url := 'https://cfdwsdydbtwaljnidirf.supabase.co/functions/v1/check-shipment-notifications',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNmZHdzZHlkYnR3YWxqbmlkaXJmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjMxMTUyODQsImV4cCI6MjA3ODY5MTI4NH0.X1sxAnlQxCavvn9B6yx1HR50MOtidM_F1P2NLk-2Bn4',
      'x-cron-hook', (SELECT value FROM app_private.config WHERE key = 'apns_hook_secret')
    ),
    body := jsonb_build_object('triggered_at', now())
  );
  $cmd$
);