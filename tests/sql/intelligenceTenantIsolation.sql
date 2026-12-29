-- Disposable Supabase only. All fixtures roll back.
BEGIN;
DO $$
DECLARE
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  u uuid := gen_random_uuid();
  v uuid := gen_random_uuid();
BEGIN
  INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
    (u,u::text||'@example.invalid','{}'),(v,v::text||'@example.invalid','{}');
  INSERT INTO public.organizations(id,name) VALUES (a,'Fixture A'),(b,'Fixture B');
  INSERT INTO public.user_organizations(user_id,organization_id,role) VALUES (u,a,'admin'),(v,b,'admin');
  INSERT INTO public.ai_intelligence_knowledge(organization_id,title,content,created_by)
    VALUES (a,'A','A',u),(b,'B','B',v);
  INSERT INTO public.ai_intelligence_limits(organization_id,monthly_budget_micro_usd,user_budget_micro_usd)
    VALUES (a,10000,1000),(b,10000,1000);
  PERFORM set_config('request.jwt.claim.sub',u::text,true);
  SET LOCAL ROLE authenticated;
  IF (SELECT count(*) FROM public.ai_intelligence_knowledge WHERE organization_id=a) <> 1
    OR EXISTS (SELECT FROM public.ai_intelligence_knowledge WHERE organization_id=b)
    OR (SELECT count(*) FROM public.ai_intelligence_limits WHERE organization_id=a) <> 1
    OR EXISTS (SELECT FROM public.ai_intelligence_limits WHERE organization_id=b)
    THEN RAISE EXCEPTION 'Tenant read isolation failed'; END IF;
  INSERT INTO public.ai_intelligence_knowledge(organization_id,title,content,created_by)
    VALUES (a,'Allowed','Allowed',u);
  BEGIN
    INSERT INTO public.ai_intelligence_knowledge(organization_id,title,content,created_by)
      VALUES (b,'Foreign','Foreign',u);
    RAISE EXCEPTION 'Foreign insert allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;
  INSERT INTO public.ai_intelligence_access(organization_id,user_id,domain,allowed) VALUES(a,u,'knowledge',false);
  SET LOCAL ROLE authenticated;
  IF EXISTS (SELECT FROM public.ai_intelligence_knowledge WHERE organization_id=a)
    THEN RAISE EXCEPTION 'Domain denial ignored'; END IF;
  BEGIN
    INSERT INTO public.ai_intelligence_knowledge(organization_id,title,content,created_by)
      VALUES (a,'Denied','Denied',u);
    RAISE EXCEPTION 'Domain denial ignored for insert';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;
  UPDATE public.ai_intelligence_access SET allowed=true WHERE organization_id=a AND user_id=u;
  UPDATE public.user_organizations SET is_active=false WHERE organization_id=a AND user_id=u;
  SET LOCAL ROLE authenticated;
  IF EXISTS (SELECT FROM public.ai_intelligence_knowledge WHERE organization_id=a)
    OR EXISTS (SELECT FROM public.ai_intelligence_limits WHERE organization_id=a)
    THEN RAISE EXCEPTION 'Revoked membership still allows reads'; END IF;
  RESET ROLE;
END $$;
ROLLBACK;
