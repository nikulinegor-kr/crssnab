-- Disposable local fixtures. No real messages or persistent changes.
BEGIN;
DO $$
DECLARE actor uuid := gen_random_uuid(); org uuid; rid uuid; admin_id uuid; purchase uuid;
BEGIN
  SELECT r.organization_id,r.id,u.user_id INTO STRICT org,rid,admin_id
    FROM public.requests r JOIN public.user_organizations u USING(organization_id)
    WHERE u.role IN ('owner','admin') AND u.is_active LIMIT 1;
  INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES(actor,actor::text||'@example.invalid','{}');
  INSERT INTO public.user_organizations(user_id,organization_id,role,is_active,planner_access,can_manage_tasks)
    VALUES(actor,org,'viewer',true,true,false);
  UPDATE public.requests SET applicant_user_id=actor WHERE id=rid;
  PERFORM set_config('request.jwt.claim.sub',actor::text,true);
  SET LOCAL ROLE authenticated;
  UPDATE public.requests SET archived=NOT coalesce(archived,false) WHERE id=rid;
  IF FOUND THEN RAISE EXCEPTION 'viewer archive of foreign request'; END IF;
  BEGIN
    UPDATE public.requests SET description='test' WHERE id=rid;
    IF FOUND THEN RAISE EXCEPTION 'viewer edit'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO public.planner_tasks(organization_id,title,created_by) VALUES(org,'test',actor);
    RAISE EXCEPTION 'viewer insert';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  IF public.crss_report_access(org) THEN RAISE EXCEPTION 'report permissions ignored'; END IF;
  BEGIN
    INSERT INTO public.procurements(organization_id,created_by,total_amount) VALUES(org,actor,1);
    RAISE EXCEPTION 'viewer purchase';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  IF has_function_privilege(current_user,'public.build_assigned_message_by_id(uuid)','execute')
    THEN RAISE EXCEPTION 'assigned message exposed'; END IF;
  IF has_function_privilege(current_user,'public.enqueue_notification(uuid,text,text,text,text,jsonb,text)','execute')
    THEN RAISE EXCEPTION 'direct enqueue access'; END IF;
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub',admin_id::text,true);
  SET LOCAL ROLE authenticated;
  UPDATE public.requests SET description='test' WHERE id=rid;
  IF NOT FOUND THEN RAISE EXCEPTION 'admin edit denied'; END IF;
  INSERT INTO public.planner_tasks(organization_id,title,created_by) VALUES(org,'test',admin_id);
  IF NOT public.crss_report_access(org) THEN RAISE EXCEPTION 'admin report denied'; END IF;
  INSERT INTO public.procurements(organization_id,created_by,total_amount)
    VALUES(org,admin_id,1) RETURNING id INTO purchase;
  INSERT INTO public.procurement_items(procurement_id,request_id,name,qty,price,total)
    VALUES(purchase,rid,'fixture',1,1,1);
  BEGIN
    UPDATE public.procurements SET created_by=actor WHERE id=purchase;
    RAISE EXCEPTION 'changed procurement author';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub',actor::text,true);
  SET LOCAL ROLE authenticated;
  UPDATE public.procurements SET total_amount=2 WHERE id=purchase;
  IF FOUND THEN RAISE EXCEPTION 'viewer changed totals'; END IF;
  UPDATE public.procurement_items SET total=2 WHERE procurement_id=purchase;
  IF FOUND THEN RAISE EXCEPTION 'viewer changed items'; END IF;
END $$;
ROLLBACK;
