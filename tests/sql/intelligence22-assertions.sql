-- Run only against the disposable fixture database.
INSERT INTO organizations VALUES ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002');
INSERT INTO user_organizations VALUES ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000001',true,'admin');
INSERT INTO profiles VALUES ('00000000-0000-0000-0000-000000000011','Тест');
INSERT INTO ai_intelligence_limits VALUES ('00000000-0000-0000-0000-000000000001',10000000,5000000,now(),1000000);
INSERT INTO ai_intelligence_profiles VALUES
 ('00000000-0000-0000-0000-000000000001','fast','lovable','google/gemini-3.1-flash-lite',250000,1500000,2048),
 ('00000000-0000-0000-0000-000000000001','work','lovable','google/gemini-3.1-flash-lite',250000,1500000,2048),
 ('00000000-0000-0000-0000-000000000001','complex','openai','gpt-6.2-sol',2000000,10000000,2048);
DO $$
DECLARE r record;
BEGIN
 SELECT * INTO r FROM reserve_intelligence_usage('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000011','fast',1000,100);
 IF r.provider<>'lovable' THEN RAISE EXCEPTION 'wrong provider'; END IF;
 PERFORM settle_intelligence_usage(r.reservation_id,1000,100,false);
 SELECT * INTO r FROM reserve_intelligence_deep_usage('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000011',1000,100);
 IF r.provider<>'openai' THEN RAISE EXCEPTION 'deep provider'; END IF;
 SELECT * INTO r FROM reserve_intelligence_audio('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000011',10000);
 IF r.provider<>'openai' THEN RAISE EXCEPTION 'audio provider'; END IF;
 SELECT * INTO r FROM reserve_intelligence_search('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000011',100,10);
 IF r.provider<>'openai' THEN RAISE EXCEPTION 'search provider'; END IF;
 BEGIN
  PERFORM reserve_intelligence_usage('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000099','fast',1,1);
  RAISE EXCEPTION 'foreign user accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 UPDATE ai_intelligence_limits SET lovable_budget_micro_usd=0;
 BEGIN
  PERFORM reserve_intelligence_usage('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000011','fast',1,1);
  RAISE EXCEPTION 'zero Lovable budget accepted';
 EXCEPTION WHEN SQLSTATE 'P0001' THEN IF SQLERRM<>'budget exceeded' THEN RAISE; END IF; END;
 UPDATE ai_intelligence_limits SET monthly_budget_micro_usd=1;
 BEGIN
  PERFORM reserve_intelligence_deep_usage('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000011',1000,100);
  RAISE EXCEPTION 'OpenAI budget accepted';
 EXCEPTION WHEN SQLSTATE 'P0001' THEN IF SQLERRM<>'budget exceeded' THEN RAISE; END IF; END;
 IF has_function_privilege('authenticated','reserve_intelligence_deep_usage(uuid,uuid,bigint,integer)','EXECUTE') THEN
  RAISE EXCEPTION 'client can reserve'; END IF;
END $$;
INSERT INTO requests(id,organization_id,description,status,payment_status,shipment_date,executor) VALUES
 ('00000000-0000-0000-0000-000000000101','00000000-0000-0000-0000-000000000001','Цепи','Новая заявка','Оплачено',current_date-1,'Тест'),
 ('00000000-0000-0000-0000-000000000102','00000000-0000-0000-0000-000000000002','Чужая','Новая заявка','Оплачено',current_date-1,NULL);
INSERT INTO telegram_settings VALUES ('00000000-0000-0000-0000-000000000001','test-chat');
DO $$
DECLARE n integer;
BEGIN
 IF (SELECT count(*) FROM logistics_attention('00000000-0000-0000-0000-000000000001',current_date))<>2 THEN RAISE EXCEPTION 'attention mismatch'; END IF;
 n:=run_logistics_automation('2026-12-31 09:00+09'); IF n<>4 THEN RAISE EXCEPTION 'unexpected first run %',n; END IF;
 IF run_logistics_automation('2026-12-31 09:00+09')<>0 THEN RAISE EXCEPTION 'duplicate automation'; END IF;
 IF (SELECT count(*) FROM notification_queue WHERE event_type='logistics.daily_brief')<>1 THEN RAISE EXCEPTION 'digest mismatch'; END IF;
 IF (SELECT count(*) FROM notifications)<>2 THEN RAISE EXCEPTION 'notification mismatch'; END IF;
END $$;
