-- CRSS Intelligence gateway. Apply only after explicit production approval.
CREATE TABLE public.ai_intelligence_limits (
  organization_id uuid PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
  monthly_budget_micro_usd bigint NOT NULL CHECK (monthly_budget_micro_usd > 0),
  user_budget_micro_usd bigint NOT NULL CHECK (user_budget_micro_usd > 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.ai_intelligence_profiles (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  profile text NOT NULL CHECK (profile IN ('fast','work','complex')),
  provider text NOT NULL CHECK (provider IN ('anthropic','openai','lovable')),
  model text NOT NULL CHECK (length(model) BETWEEN 1 AND 100),
  input_micro_usd_per_million bigint NOT NULL CHECK (input_micro_usd_per_million > 0),
  output_micro_usd_per_million bigint NOT NULL CHECK (output_micro_usd_per_million > 0),
  max_output_tokens integer NOT NULL CHECK (max_output_tokens BETWEEN 1 AND 16000),
  PRIMARY KEY (organization_id, profile)
);
CREATE TABLE public.ai_intelligence_usage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  period_start date NOT NULL,
  profile text NOT NULL,
  provider text NOT NULL,
  model text NOT NULL,
  status text NOT NULL CHECK (status IN ('reserved','completed','failed')),
  input_rate bigint NOT NULL CHECK (input_rate > 0),
  output_rate bigint NOT NULL CHECK (output_rate > 0),
  reserved_micro_usd bigint NOT NULL CHECK (reserved_micro_usd >= 0),
  charged_micro_usd bigint NOT NULL CHECK (charged_micro_usd >= 0),
  input_tokens bigint,
  output_tokens bigint,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE INDEX ai_intelligence_usage_period ON public.ai_intelligence_usage(organization_id, period_start, user_id);
ALTER TABLE public.ai_intelligence_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_intelligence_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_intelligence_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_intelligence_limits, public.ai_intelligence_profiles, public.ai_intelligence_usage FROM anon, authenticated;
GRANT SELECT ON public.ai_intelligence_limits, public.ai_intelligence_profiles, public.ai_intelligence_usage TO authenticated;
GRANT ALL ON public.ai_intelligence_limits, public.ai_intelligence_profiles, public.ai_intelligence_usage TO service_role;
CREATE POLICY intelligence_limits_admin_read ON public.ai_intelligence_limits FOR SELECT TO authenticated
  USING (public.user_is_org_admin(auth.uid(), organization_id));
CREATE POLICY intelligence_profiles_admin_read ON public.ai_intelligence_profiles FOR SELECT TO authenticated
  USING (public.user_is_org_admin(auth.uid(), organization_id));
CREATE POLICY intelligence_usage_admin_read ON public.ai_intelligence_usage FOR SELECT TO authenticated
  USING (public.user_is_org_admin(auth.uid(), organization_id));

-- Only the server can reserve or settle usage. A row lock serializes reservations per organization.
CREATE FUNCTION public.reserve_intelligence_usage(p_org uuid, p_user uuid, p_profile text, p_input bigint, p_output integer)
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
    INTO org_used,user_used FROM public.ai_intelligence_usage WHERE organization_id=p_org AND period_start=period;
  IF org_used+cost > lim.monthly_budget_micro_usd OR user_used+cost > lim.user_budget_micro_usd THEN
    RAISE EXCEPTION 'budget exceeded' USING ERRCODE='P0001';
  END IF;
  INSERT INTO public.ai_intelligence_usage(organization_id,user_id,period_start,profile,provider,model,status,input_rate,output_rate,reserved_micro_usd,charged_micro_usd)
    VALUES(p_org,p_user,period,p_profile,cfg.provider,cfg.model,'reserved',cfg.input_micro_usd_per_million,cfg.output_micro_usd_per_million,cost,cost) RETURNING id INTO rid;
  RETURN QUERY SELECT rid,cfg.provider,cfg.model,least(p_output,cfg.max_output_tokens);
END $$;

CREATE FUNCTION public.settle_intelligence_usage(p_id uuid, p_input bigint, p_output bigint, p_failed boolean)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE rec public.ai_intelligence_usage%ROWTYPE; cost bigint;
BEGIN
  SELECT * INTO rec FROM public.ai_intelligence_usage WHERE id=p_id FOR UPDATE;
  IF NOT FOUND OR rec.status <> 'reserved' THEN RAISE EXCEPTION 'reservation unavailable'; END IF;
  IF p_failed OR p_input IS NULL OR p_output IS NULL THEN
    UPDATE public.ai_intelligence_usage SET status='failed',finished_at=now() WHERE id=p_id;
    RETURN;
  END IF;
  IF p_input < 0 OR p_output < 0 THEN RAISE EXCEPTION 'invalid usage'; END IF;
  cost := ceil((p_input::numeric*rec.input_rate+p_output::numeric*rec.output_rate)/1000000)::bigint;
  UPDATE public.ai_intelligence_usage SET status='completed',input_tokens=p_input,output_tokens=p_output,
    charged_micro_usd=cost,finished_at=now() WHERE id=p_id;
END $$;
REVOKE ALL ON FUNCTION public.reserve_intelligence_usage(uuid,uuid,text,bigint,integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.settle_intelligence_usage(uuid,bigint,bigint,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_intelligence_usage(uuid,uuid,text,bigint,integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.settle_intelligence_usage(uuid,bigint,bigint,boolean) TO service_role;

CREATE TABLE public.ai_intelligence_instructions (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  domain text NOT NULL CHECK (domain IN ('executive','procurement','finance','materials','logistics','international','documents','crm','knowledge')),
  version integer NOT NULL CHECK (version > 0),
  content text NOT NULL CHECK (length(content) BETWEEN 1 AND 8000),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, domain, version)
);
ALTER TABLE public.ai_intelligence_instructions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_intelligence_instructions FROM anon, authenticated;
GRANT SELECT ON public.ai_intelligence_instructions TO authenticated;
GRANT ALL ON public.ai_intelligence_instructions TO service_role;
CREATE POLICY intelligence_instructions_admin_read ON public.ai_intelligence_instructions FOR SELECT TO authenticated
  USING (public.user_is_org_admin(auth.uid(), organization_id));

CREATE FUNCTION public.configure_intelligence(p_org uuid, p_monthly bigint, p_user bigint, p_profiles jsonb)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE item jsonb;
BEGIN
  IF jsonb_typeof(p_profiles) <> 'array' OR jsonb_array_length(p_profiles) <> 3 THEN
    RAISE EXCEPTION 'three profiles required';
  END IF;
  INSERT INTO public.ai_intelligence_limits(organization_id,monthly_budget_micro_usd,user_budget_micro_usd)
    VALUES(p_org,p_monthly,p_user)
    ON CONFLICT(organization_id) DO UPDATE SET monthly_budget_micro_usd=excluded.monthly_budget_micro_usd,
      user_budget_micro_usd=excluded.user_budget_micro_usd,updated_at=now();
  FOR item IN SELECT value FROM jsonb_array_elements(p_profiles) LOOP
    INSERT INTO public.ai_intelligence_profiles(organization_id,profile,provider,model,input_micro_usd_per_million,output_micro_usd_per_million,max_output_tokens)
    VALUES(p_org,item->>'profile',coalesce(item->>'provider','anthropic'),item->>'model',(item->>'input_rate')::bigint,(item->>'output_rate')::bigint,(item->>'max_output_tokens')::integer)
    ON CONFLICT(organization_id,profile) DO UPDATE SET provider=excluded.provider,model=excluded.model,
      input_micro_usd_per_million=excluded.input_micro_usd_per_million,
      output_micro_usd_per_million=excluded.output_micro_usd_per_million,max_output_tokens=excluded.max_output_tokens;
  END LOOP;
  IF (SELECT count(DISTINCT value->>'profile') FROM jsonb_array_elements(p_profiles)) <> 3 THEN
    RAISE EXCEPTION 'duplicate profiles';
  END IF;
END $$;
CREATE FUNCTION public.append_intelligence_instruction(p_org uuid, p_domain text, p_content text, p_user uuid)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE next_version integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_org::text || ':' || p_domain,0));
  SELECT coalesce(max(version),0)+1 INTO next_version FROM public.ai_intelligence_instructions
    WHERE organization_id=p_org AND domain=p_domain;
  INSERT INTO public.ai_intelligence_instructions(organization_id,domain,version,content,created_by)
    VALUES(p_org,p_domain,next_version,p_content,p_user);
  RETURN next_version;
END $$;
REVOKE ALL ON FUNCTION public.configure_intelligence(uuid,bigint,bigint,jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.append_intelligence_instruction(uuid,text,text,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.configure_intelligence(uuid,bigint,bigint,jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.append_intelligence_instruction(uuid,text,text,uuid) TO service_role;
CREATE FUNCTION public.intelligence_monthly_usage(p_org uuid)
RETURNS TABLE(profile text, requests bigint, input_tokens numeric, output_tokens numeric, charged_micro_usd numeric)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT u.profile,count(*),coalesce(sum(u.input_tokens),0),coalesce(sum(u.output_tokens),0),coalesce(sum(u.charged_micro_usd),0)
  FROM public.ai_intelligence_usage u
  WHERE u.organization_id=p_org AND u.period_start=date_trunc('month',now() AT TIME ZONE 'UTC')::date
  GROUP BY u.profile
$$;
REVOKE ALL ON FUNCTION public.intelligence_monthly_usage(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.intelligence_monthly_usage(uuid) TO service_role;

CREATE TABLE public.ai_intelligence_knowledge (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  content text NOT NULL CHECK (length(content) BETWEEN 1 AND 30000),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_intelligence_knowledge_org ON public.ai_intelligence_knowledge(organization_id,created_at DESC);
ALTER TABLE public.ai_intelligence_knowledge ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_intelligence_knowledge FROM anon, authenticated;
GRANT SELECT, INSERT ON public.ai_intelligence_knowledge TO authenticated;
GRANT ALL ON public.ai_intelligence_knowledge TO service_role;
CREATE POLICY intelligence_knowledge_read ON public.ai_intelligence_knowledge FOR SELECT TO authenticated
  USING (public.user_has_org_access(auth.uid(),organization_id));
CREATE POLICY intelligence_knowledge_insert ON public.ai_intelligence_knowledge FOR INSERT TO authenticated
  WITH CHECK (public.user_is_org_admin(auth.uid(),organization_id) AND created_by=auth.uid());

-- Optional per-user restrictions supplement existing CRM permissions.
CREATE TABLE public.ai_intelligence_access (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  domain text NOT NULL CHECK (domain IN ('executive','procurement','finance','materials','logistics','international','documents','crm','knowledge')),
  allowed boolean NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,user_id,domain)
);
ALTER TABLE public.ai_intelligence_access ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_intelligence_access FROM anon, authenticated;
GRANT ALL ON public.ai_intelligence_access TO service_role;

CREATE FUNCTION public.intelligence_domain_allowed(p_org uuid,p_user uuid,p_domain text)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT public.user_has_org_access(p_user,p_org) AND coalesce(
    (SELECT a.allowed FROM public.ai_intelligence_access a
      WHERE a.organization_id=p_org AND a.user_id=p_user AND a.domain=p_domain), true)
$$;
REVOKE ALL ON FUNCTION public.intelligence_domain_allowed(uuid,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.intelligence_domain_allowed(uuid,uuid,text) TO service_role;
