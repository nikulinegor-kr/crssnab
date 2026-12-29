-- Durable procurement work. Only the server writes job state; reads remain scoped.
CREATE TABLE public.ai_procurement_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  request_id uuid NOT NULL REFERENCES public.requests(id),
  user_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','running','completed','cancelled','failed')),
  step integer NOT NULL DEFAULT 0 CHECK(step BETWEEN 0 AND 3),
  public_query text NOT NULL DEFAULT '' CHECK(length(public_query)<=200),
  result jsonb NOT NULL DEFAULT '{}'::jsonb,
  error text,
  lease_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ai_procurement_jobs_active ON public.ai_procurement_jobs(organization_id,request_id,user_id)
 WHERE status IN ('queued','running');
ALTER TABLE public.ai_procurement_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_procurement_jobs FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.ai_procurement_jobs TO authenticated;
GRANT ALL ON public.ai_procurement_jobs TO service_role;
CREATE POLICY procurement_job_read ON public.ai_procurement_jobs FOR SELECT TO authenticated USING (
 user_id=auth.uid() AND public.user_has_org_access(auth.uid(),organization_id)
 AND public.user_has_permission(auth.uid(),organization_id,'ai.use')
 AND EXISTS(SELECT FROM public.requests r WHERE r.id=ai_procurement_jobs.request_id AND r.organization_id=ai_procurement_jobs.organization_id)
);

-- Search fees are charged alongside tokens under the same organization lock.
ALTER TABLE public.ai_intelligence_usage ADD COLUMN tool_fee_micro_usd bigint NOT NULL DEFAULT 0 CHECK(tool_fee_micro_usd>=0);
CREATE FUNCTION public.reserve_intelligence_search(p_org uuid,p_user uuid,p_input bigint,p_output integer)
RETURNS TABLE(reservation_id uuid,provider text,model text,max_output_tokens integer)
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE r record; lim public.ai_intelligence_limits%ROWTYPE; total numeric; personal numeric;
BEGIN
 SELECT * INTO r FROM public.reserve_intelligence_usage(p_org,p_user,'fast',p_input,p_output);
 IF r.provider <> 'openai' THEN RAISE EXCEPTION 'OpenAI profile required'; END IF;
 SELECT * INTO lim FROM public.ai_intelligence_limits WHERE organization_id=p_org FOR UPDATE;
 SELECT coalesce(sum(charged_micro_usd),0),coalesce(sum(charged_micro_usd) FILTER(WHERE user_id=p_user),0)
 INTO total,personal FROM public.ai_intelligence_usage
 WHERE organization_id=p_org AND period_start=date_trunc('month',now() AT TIME ZONE 'UTC')::date;
 IF total+10000>lim.monthly_budget_micro_usd OR personal+10000>lim.user_budget_micro_usd THEN
   RAISE EXCEPTION 'budget exceeded';
 END IF;
 UPDATE public.ai_intelligence_usage SET tool_fee_micro_usd=10000,
 reserved_micro_usd=reserved_micro_usd+10000,charged_micro_usd=charged_micro_usd+10000 WHERE id=r.reservation_id;
 RETURN QUERY SELECT r.reservation_id,r.provider,r.model,r.max_output_tokens;
END $$;
CREATE FUNCTION public.settle_intelligence_search(p_id uuid,p_input bigint,p_output bigint)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 PERFORM public.settle_intelligence_usage(p_id,p_input,p_output,false);
 UPDATE public.ai_intelligence_usage SET charged_micro_usd=charged_micro_usd+tool_fee_micro_usd WHERE id=p_id;
END $$;
REVOKE ALL ON FUNCTION public.reserve_intelligence_search(uuid,uuid,bigint,integer),
 public.settle_intelligence_search(uuid,bigint,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_intelligence_search(uuid,uuid,bigint,integer),
 public.settle_intelligence_search(uuid,bigint,bigint) TO service_role;

-- Audio is charged by duration. Reserve an operator-configured upper bound
-- against the same budget before calling the transcription endpoint.
CREATE FUNCTION public.reserve_intelligence_audio(p_org uuid,p_user uuid,p_fee bigint)
RETURNS TABLE(reservation_id uuid,provider text,model text,max_output_tokens integer)
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE r record; lim public.ai_intelligence_limits%ROWTYPE; total numeric; personal numeric;
BEGIN
 IF p_fee IS NULL OR p_fee<1 OR p_fee>1000000 THEN RAISE EXCEPTION 'invalid audio ceiling'; END IF;
 SELECT * INTO r FROM public.reserve_intelligence_usage(p_org,p_user,'fast',0,1);
 IF r.provider <> 'openai' THEN RAISE EXCEPTION 'OpenAI profile required'; END IF;
 SELECT * INTO lim FROM public.ai_intelligence_limits WHERE organization_id=p_org FOR UPDATE;
 SELECT coalesce(sum(charged_micro_usd),0),coalesce(sum(charged_micro_usd) FILTER(WHERE user_id=p_user),0)
 INTO total,personal FROM public.ai_intelligence_usage
 WHERE organization_id=p_org AND period_start=date_trunc('month',now() AT TIME ZONE 'UTC')::date;
 IF total+p_fee>lim.monthly_budget_micro_usd OR personal+p_fee>lim.user_budget_micro_usd THEN RAISE EXCEPTION 'budget exceeded'; END IF;
 UPDATE public.ai_intelligence_usage SET tool_fee_micro_usd=p_fee,
 reserved_micro_usd=reserved_micro_usd+p_fee,charged_micro_usd=charged_micro_usd+p_fee WHERE id=r.reservation_id;
 RETURN QUERY SELECT r.reservation_id,r.provider,r.model,r.max_output_tokens;
END $$;
REVOKE ALL ON FUNCTION public.reserve_intelligence_audio(uuid,uuid,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_intelligence_audio(uuid,uuid,bigint) TO service_role;
