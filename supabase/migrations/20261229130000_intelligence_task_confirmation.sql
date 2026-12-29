CREATE TABLE public.ai_action_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  user_id uuid NOT NULL,
  request_id uuid NOT NULL REFERENCES public.requests(id),
  request_updated_at timestamptz,
  payload jsonb NOT NULL,
  canonical_hash text GENERATED ALWAYS AS (md5(payload::text)) STORED,
  confirmed_payload jsonb,
  confirmed_by uuid,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '24 hours',
  created_at timestamptz NOT NULL DEFAULT now(),
  confirmed_at timestamptz,
  task_id uuid REFERENCES public.planner_tasks(id)
);
ALTER TABLE public.ai_action_proposals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_action_proposals FROM anon, authenticated;
GRANT ALL ON public.ai_action_proposals TO service_role;

-- Only the authenticated user can confirm their own proposal. The row lock makes retries safe.
CREATE FUNCTION public.confirm_intelligence_task(p_id uuid, p_hash text, p_patch jsonb DEFAULT '{}'::jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.ai_action_proposals%ROWTYPE; r public.requests%ROWTYPE;
  v jsonb; task uuid; assignee uuid; title_text text; priority_text text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
  SELECT * INTO p FROM public.ai_action_proposals WHERE id=p_id AND user_id=auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Proposal unavailable' USING ERRCODE='42501'; END IF;
  IF NOT public.user_has_org_access(auth.uid(),p.organization_id)
    OR NOT public.intelligence_domain_allowed(p.organization_id,auth.uid(),'crm')
    OR NOT public.user_has_permission(auth.uid(),p.organization_id,'ai.use')
    OR NOT public.user_has_permission(auth.uid(),p.organization_id,'ai.confirm')
    OR NOT public.user_has_permission(auth.uid(),p.organization_id,'crm.requests')
    OR EXISTS (SELECT 1 FROM public.user_permissions u WHERE u.user_id=auth.uid()
      AND u.organization_id=p.organization_id AND u.permission_key='crm' AND NOT u.allowed)
    OR NOT public.user_has_planner_access(auth.uid(),p.organization_id)
  THEN RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;
  SELECT * INTO r FROM public.requests WHERE id=p.request_id AND organization_id=p.organization_id FOR SHARE;
  IF NOT FOUND OR public.user_can_view_request(auth.uid(),p.organization_id,r.applicant_user_id) IS NOT TRUE
  THEN RAISE EXCEPTION 'Request unavailable' USING ERRCODE='42501'; END IF;
  IF p_hash IS DISTINCT FROM p.canonical_hash THEN RAISE EXCEPTION 'Proposal changed'; END IF;
  IF p.task_id IS NOT NULL THEN
    IF p.confirmed_payload IS DISTINCT FROM (p.payload || p_patch) THEN RAISE EXCEPTION 'Confirmation conflict'; END IF;
    RETURN p.task_id;
  END IF;
  IF p.expires_at <= now() THEN RAISE EXCEPTION 'Proposal expired'; END IF;
  IF r.updated_at IS DISTINCT FROM p.request_updated_at THEN RAISE EXCEPTION 'Request changed; prepare a new proposal'; END IF;
  IF jsonb_typeof(p_patch)<>'object' OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_patch) k
    WHERE k NOT IN ('title','description','assignee_id','due_date','priority'))
  THEN RAISE EXCEPTION 'Invalid proposal'; END IF;
  v := p.payload || p_patch;
  title_text := trim(v->>'title'); priority_text := v->>'priority';
  IF title_text IS NULL OR length(title_text) NOT BETWEEN 1 AND 255
    OR length(coalesce(v->>'description',''))>5000 OR priority_text IS NULL OR priority_text NOT IN ('low','medium','high','urgent','critical')
  THEN RAISE EXCEPTION 'Invalid task fields'; END IF;
  assignee := nullif(v->>'assignee_id','')::uuid;
  IF assignee IS NOT NULL AND (NOT public.user_has_planner_access(assignee,p.organization_id)
    OR (assignee<>auth.uid() AND NOT public.user_can_manage_tasks(auth.uid(),p.organization_id)))
  THEN RAISE EXCEPTION 'Assignment denied' USING ERRCODE='42501'; END IF;
  INSERT INTO public.planner_tasks(organization_id,request_id,title,description,status,priority,assignee_id,due_date,created_by,source)
    VALUES(p.organization_id,p.request_id,title_text,v->>'description','backlog',priority_text,assignee,
      nullif(v->>'due_date','')::date,auth.uid(),'manual') RETURNING id INTO task;
  -- Existing planner triggers record activity and deliver assignment notifications.
  UPDATE public.ai_action_proposals SET confirmed_payload=v,confirmed_by=auth.uid(),confirmed_at=now(),task_id=task WHERE id=p.id;
  RETURN task;
END $$;
REVOKE ALL ON FUNCTION public.confirm_intelligence_task(uuid,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.confirm_intelligence_task(uuid,text,jsonb) TO authenticated;
