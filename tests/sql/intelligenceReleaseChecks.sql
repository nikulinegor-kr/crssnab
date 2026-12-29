-- Read-only smoke checks for an isolated, migrated Supabase database.
BEGIN READ ONLY;
DO $$
DECLARE t text; fn text; r regprocedure;
BEGIN
  FOREACH t IN ARRAY ARRAY['access','features','instructions','knowledge','limits','profiles','usage'] LOOP
    IF NOT EXISTS (SELECT FROM pg_class WHERE oid = to_regclass('public.ai_intelligence_' || t)
        AND relkind = 'r' AND relrowsecurity) THEN
      RAISE EXCEPTION 'Missing AI table or RLS disabled: %', t;
    END IF;
  END LOOP;
  FOREACH fn IN ARRAY ARRAY['append_intelligence_instruction','configure_intelligence',
      'intelligence_domain_allowed','intelligence_monthly_usage','reserve_intelligence_usage',
      'settle_intelligence_usage','confirm_intelligence_task','intelligence_current_user_allowed'] LOOP
    IF NOT EXISTS (SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname=fn) THEN
      RAISE EXCEPTION 'Missing function: %', fn;
    END IF;
    FOR r IN SELECT oid::regprocedure FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname=fn LOOP
      IF has_function_privilege('anon',r,'EXECUTE') OR
        has_function_privilege('authenticated',r,'EXECUTE') IS DISTINCT FROM
          (fn IN ('confirm_intelligence_task','intelligence_current_user_allowed')) OR
        NOT has_function_privilege('service_role',r,'EXECUTE') THEN
        RAISE EXCEPTION 'Unexpected execution rights: %', r;
      END IF;
    END LOOP;
  END LOOP;
END $$;
ROLLBACK;
