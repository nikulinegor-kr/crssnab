-- Run in a disposable database after the release migrations.
BEGIN;
SET LOCAL ROLE authenticated;
DO $$
DECLARE field text;
BEGIN
  FOREACH field IN ARRAY ARRAY['id','organization_id','created_by','created_at'] LOOP
    BEGIN
      EXECUTE format('UPDATE public.ai_analytics_reports SET %I = DEFAULT WHERE false', field);
      RAISE EXCEPTION 'mutable report identity: %', field;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END LOOP;
  UPDATE public.ai_analytics_reports SET summary = DEFAULT WHERE false;
END $$;
RESET ROLE;
DO $$
DECLARE member_id uuid; org uuid; report_id uuid := gen_random_uuid();
BEGIN
  SELECT user_id, organization_id INTO STRICT member_id, org
    FROM public.user_organizations WHERE is_active LIMIT 1;
  PERFORM set_config('request.jwt.claim.sub', member_id::text, true);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.ai_analytics_reports(id,organization_id,created_by,period_from,period_to,content)
    VALUES(report_id,org,member_id,current_date,current_date,'synthetic');
  UPDATE public.ai_analytics_reports SET summary='test' WHERE id=report_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'author edit denied'; END IF;
  RESET ROLE;
  UPDATE public.user_organizations SET is_active=false
    WHERE organization_id=org AND user_id=member_id;
  SET LOCAL ROLE authenticated;
  UPDATE public.ai_analytics_reports SET summary='denied' WHERE id=report_id;
  IF FOUND THEN RAISE EXCEPTION 'inactive edit'; END IF;
  DELETE FROM public.ai_analytics_reports WHERE id=report_id;
  IF FOUND THEN RAISE EXCEPTION 'inactive delete'; END IF;
END $$;
ROLLBACK;
