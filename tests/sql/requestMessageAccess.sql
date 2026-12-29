-- Isolated release database only.
BEGIN;
DO $$
DECLARE
  actor uuid; req uuid; outsider uuid := gen_random_uuid();
BEGIN
  SELECT u.user_id, r.id INTO STRICT actor, req
  FROM public.requests r JOIN public.user_organizations u USING (organization_id)
  WHERE u.role IN ('admin','owner') AND u.is_active LIMIT 1;
  SET LOCAL ROLE anon;
  BEGIN
    PERFORM public.build_request_message_by_id(req);
    RAISE EXCEPTION 'anon allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub',outsider::text,true);
  SET LOCAL ROLE authenticated;
  IF public.build_request_message_by_id(req) IS NOT NULL THEN RAISE EXCEPTION 'foreign request'; END IF;
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub',actor::text,true);
  SET LOCAL ROLE authenticated;
  IF public.build_request_message_by_id(req) IS NULL THEN RAISE EXCEPTION 'admin denied'; END IF;
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.role','service_role',true);
  SET LOCAL ROLE service_role;
  IF public.build_request_message_by_id(req) IS NULL THEN RAISE EXCEPTION 'notification service denied'; END IF;
END $$;
ROLLBACK;
