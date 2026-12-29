-- Separate Lovable estimates from the existing OpenAI budget. Disabled until an admin sets a cap.
ALTER TABLE public.ai_intelligence_limits ADD COLUMN lovable_budget_micro_usd bigint NOT NULL DEFAULT 0 CHECK (lovable_budget_micro_usd>=0);
CREATE OR REPLACE FUNCTION public.reserve_intelligence_usage(p_org uuid, p_user uuid, p_profile text, p_input bigint, p_output integer)
RETURNS TABLE(reservation_id uuid, provider text, model text, max_output_tokens integer)
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  lim public.ai_intelligence_limits%ROWTYPE;
  cfg public.ai_intelligence_profiles%ROWTYPE;
  period date := date_trunc('month', now() AT TIME ZONE 'UTC')::date;
  cost bigint;
  org_used numeric;
  user_used numeric;
  rid uuid;
BEGIN
  IF p_input IS NULL OR p_output IS NULL OR p_input < 0 OR p_output < 1 OR p_user IS NULL OR NOT public.user_has_org_access(p_user,p_org) THEN
    RAISE EXCEPTION 'invalid access or usage' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO lim FROM public.ai_intelligence_limits WHERE organization_id=p_org FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'budget not configured' USING ERRCODE='P0001'; END IF;
  SELECT * INTO cfg FROM public.ai_intelligence_profiles WHERE organization_id=p_org AND profile=p_profile;
  IF NOT FOUND THEN RAISE EXCEPTION 'profile not configured or output limit exceeded' USING ERRCODE='P0001'; END IF;
  cost := ceil((p_input::numeric * cfg.input_micro_usd_per_million + least(p_output,cfg.max_output_tokens)::numeric * cfg.output_micro_usd_per_million) / 1000000)::bigint;
  SELECT coalesce(sum(charged_micro_usd),0), coalesce(sum(charged_micro_usd) FILTER (WHERE user_id=p_user),0)
    INTO org_used,user_used FROM public.ai_intelligence_usage u WHERE u.organization_id=p_org AND u.period_start=period AND (CASE WHEN cfg.provider='lovable' THEN u.provider='lovable' ELSE u.provider<>'lovable' END);
  IF cfg.provider='lovable' AND (lim.lovable_budget_micro_usd=0 OR org_used+cost>lim.lovable_budget_micro_usd) THEN
    RAISE EXCEPTION 'budget exceeded' USING ERRCODE='P0001';
  END IF;
  IF cfg.provider<>'lovable' AND (org_used+cost > lim.monthly_budget_micro_usd OR user_used+cost > lim.user_budget_micro_usd) THEN
    RAISE EXCEPTION 'budget exceeded' USING ERRCODE='P0001';
  END IF;
  INSERT INTO public.ai_intelligence_usage(organization_id,user_id,period_start,profile,provider,model,status,input_rate,output_rate,reserved_micro_usd,charged_micro_usd)
    VALUES(p_org,p_user,period,p_profile,cfg.provider,cfg.model,'reserved',cfg.input_micro_usd_per_million,cfg.output_micro_usd_per_million,cost,cost) RETURNING id INTO rid;
  RETURN QUERY SELECT rid,cfg.provider,cfg.model,least(p_output,cfg.max_output_tokens);
END $$;


CREATE FUNCTION public.reserve_intelligence_deep_usage(p_org uuid,p_user uuid,p_input bigint,p_output integer)
RETURNS TABLE(reservation_id uuid,provider text,model text,max_output_tokens integer)
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.ai_intelligence_profiles p WHERE p.organization_id=p_org AND p.profile='complex' AND p.provider='openai') THEN
   RAISE EXCEPTION 'OpenAI complex profile not configured';
 END IF;
 RETURN QUERY SELECT * FROM public.reserve_intelligence_usage(p_org,p_user,'complex',p_input,p_output);
END $$;
REVOKE ALL ON FUNCTION public.reserve_intelligence_deep_usage(uuid,uuid,bigint,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_intelligence_deep_usage(uuid,uuid,bigint,integer) TO service_role;
CREATE FUNCTION public.configure_lovable_budget(p_org uuid,p_budget bigint) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF p_budget IS NULL OR p_budget<0 OR p_budget>1000000000000 THEN RAISE EXCEPTION 'invalid budget'; END IF;
 UPDATE public.ai_intelligence_limits SET lovable_budget_micro_usd=p_budget,updated_at=now() WHERE organization_id=p_org;
 IF NOT FOUND THEN RAISE EXCEPTION 'budget not configured'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.configure_lovable_budget(uuid,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.configure_lovable_budget(uuid,bigint) TO service_role;
CREATE FUNCTION public.intelligence_usage_by_provider(p_org uuid)
RETURNS TABLE(provider text,requests bigint,charged_micro_usd numeric)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT u.provider,count(*),coalesce(sum(u.charged_micro_usd),0)
 FROM public.ai_intelligence_usage u WHERE u.organization_id=p_org
 AND u.period_start=date_trunc('month',now() AT TIME ZONE 'UTC')::date GROUP BY u.provider
$$;
REVOKE ALL ON FUNCTION public.intelligence_usage_by_provider(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.intelligence_usage_by_provider(uuid) TO service_role;

CREATE FUNCTION public.configure_intelligence_hybrid(p_org uuid,p_monthly bigint,p_user bigint,p_profiles jsonb,p_lovable bigint)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 PERFORM public.configure_intelligence(p_org,p_monthly,p_user,p_profiles);
 IF p_lovable IS NOT NULL THEN PERFORM public.configure_lovable_budget(p_org,p_lovable); END IF;
END $$;
REVOKE ALL ON FUNCTION public.configure_intelligence_hybrid(uuid,bigint,bigint,jsonb,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.configure_intelligence_hybrid(uuid,bigint,bigint,jsonb,bigint) TO service_role;

-- Specialized OpenAI tools never inherit the everyday Gemini profile.
CREATE OR REPLACE FUNCTION public.reserve_intelligence_search(p_org uuid,p_user uuid,p_input bigint,p_output integer)
RETURNS TABLE(reservation_id uuid,provider text,model text,max_output_tokens integer)
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE r record; lim public.ai_intelligence_limits%ROWTYPE; total numeric; personal numeric;
BEGIN
 SELECT * INTO r FROM public.reserve_intelligence_deep_usage(p_org,p_user,p_input,p_output);
 IF r.provider <> 'openai' THEN RAISE EXCEPTION 'OpenAI profile required'; END IF;
 SELECT * INTO lim FROM public.ai_intelligence_limits WHERE organization_id=p_org FOR UPDATE;
 SELECT coalesce(sum(charged_micro_usd),0),coalesce(sum(charged_micro_usd) FILTER(WHERE user_id=p_user),0)
 INTO total,personal FROM public.ai_intelligence_usage u
 WHERE u.organization_id=p_org AND u.provider<>'lovable' AND period_start=date_trunc('month',now() AT TIME ZONE 'UTC')::date;
 IF total+10000>lim.monthly_budget_micro_usd OR personal+10000>lim.user_budget_micro_usd THEN
   RAISE EXCEPTION 'budget exceeded';
 END IF;
 UPDATE public.ai_intelligence_usage SET tool_fee_micro_usd=10000,
 reserved_micro_usd=reserved_micro_usd+10000,charged_micro_usd=charged_micro_usd+10000 WHERE id=r.reservation_id;
 RETURN QUERY SELECT r.reservation_id,r.provider,r.model,r.max_output_tokens;
END $$;

-- Specialized OpenAI tools never inherit the everyday Gemini profile.
CREATE OR REPLACE FUNCTION public.reserve_intelligence_audio(p_org uuid,p_user uuid,p_fee bigint)
RETURNS TABLE(reservation_id uuid,provider text,model text,max_output_tokens integer)
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE r record; lim public.ai_intelligence_limits%ROWTYPE; total numeric; personal numeric;
BEGIN
 IF p_fee IS NULL OR p_fee<1 OR p_fee>1000000 THEN RAISE EXCEPTION 'invalid audio ceiling'; END IF;
 SELECT * INTO r FROM public.reserve_intelligence_deep_usage(p_org,p_user,0,1);
 IF r.provider <> 'openai' THEN RAISE EXCEPTION 'OpenAI profile required'; END IF;
 SELECT * INTO lim FROM public.ai_intelligence_limits WHERE organization_id=p_org FOR UPDATE;
 SELECT coalesce(sum(charged_micro_usd),0),coalesce(sum(charged_micro_usd) FILTER(WHERE user_id=p_user),0)
 INTO total,personal FROM public.ai_intelligence_usage u
 WHERE u.organization_id=p_org AND u.provider<>'lovable' AND period_start=date_trunc('month',now() AT TIME ZONE 'UTC')::date;
 IF total+p_fee>lim.monthly_budget_micro_usd OR personal+p_fee>lim.user_budget_micro_usd THEN RAISE EXCEPTION 'budget exceeded'; END IF;
 UPDATE public.ai_intelligence_usage SET tool_fee_micro_usd=p_fee,
 reserved_micro_usd=reserved_micro_usd+p_fee,charged_micro_usd=charged_micro_usd+p_fee WHERE id=r.reservation_id;
 RETURN QUERY SELECT r.reservation_id,r.provider,r.model,r.max_output_tokens;
END $$;
