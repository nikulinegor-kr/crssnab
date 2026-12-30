INSERT INTO public.planner_tasks VALUES
 ('00000000-0000-0000-0000-000000000601','00000000-0000-0000-0000-000000000001','Открытая задача','Сотрудник','2026-12-01',null,false,false,'todo'),
 ('00000000-0000-0000-0000-000000000602','00000000-0000-0000-0000-000000000001','Секретная задача','Сотрудник','2026-12-01',null,false,true,'todo');
INSERT INTO public.user_organizations VALUES ('00000000-0000-0000-0000-000000000701','00000000-0000-0000-0000-000000000001',true,'admin');
UPDATE public.requests SET contractor='Поставщик',invoice_number='A-1',amount=100,shipment_date='2026-12-01'
 WHERE id='00000000-0000-0000-0000-000000000103';
INSERT INTO public.agent_report_data VALUES ('00000000-0000-0000-0000-000000000801','00000000-0000-0000-0000-000000000001','2026-12-01','2026-12-31');
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000701',false);
DO $$ DECLARE b text; n integer; BEGIN
 b:=public.build_executive_max_digest('00000000-0000-0000-0000-000000000001','2026-12-31');
 IF b LIKE '%Секретная задача%' OR b LIKE '%Доставлена%' OR b LIKE '%Чужая%' THEN RAISE EXCEPTION 'digest leaks'; END IF;
 IF b NOT LIKE '%Открытая задача%' THEN RAISE EXCEPTION 'task missing'; END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(public.preview_agent_expense_transfer(
  '00000000-0000-0000-0000-000000000801',ARRAY['00000000-0000-0000-0000-000000000103'::uuid])) x WHERE x->>'status'='ready') THEN RAISE EXCEPTION 'preview failed'; END IF;
 n:=public.apply_agent_expense_transfer('00000000-0000-0000-0000-000000000801',ARRAY['00000000-0000-0000-0000-000000000103'::uuid]);
 IF n<>1 OR public.apply_agent_expense_transfer('00000000-0000-0000-0000-000000000801',ARRAY['00000000-0000-0000-0000-000000000103'::uuid])<>0 THEN RAISE EXCEPTION 'transfer duplicate'; END IF;
 PERFORM public.run_logistics_automation('2026-12-31 07:30+09');
 PERFORM public.run_executive_automation('2026-12-31 07:25+09');
 IF EXISTS(SELECT 1 FROM public.notification_queue WHERE platform='max') THEN RAISE EXCEPTION 'early digest'; END IF;
 PERFORM public.run_executive_automation('2026-12-31 07:30+09');
 PERFORM public.run_executive_automation('2026-12-31 07:35+09');
 IF (SELECT count(*) FROM public.notification_queue WHERE platform='max')<>1 THEN RAISE EXCEPTION 'duplicate digest'; END IF;
 IF (SELECT count(*) FROM public.ai_executive_digest_history)<>1 THEN RAISE EXCEPTION 'history missing'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000702',false);
DO $$ BEGIN
 BEGIN
  PERFORM public.apply_agent_expense_transfer('00000000-0000-0000-0000-000000000801',ARRAY['00000000-0000-0000-0000-000000000103'::uuid]);
  RAISE EXCEPTION 'unauthorized transfer';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
