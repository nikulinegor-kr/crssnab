INSERT INTO organizations VALUES ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002');
INSERT INTO user_organizations VALUES ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000001',true,'admin');
INSERT INTO max_groups VALUES
 ('00000000-0000-0000-0000-000000000021','00000000-0000-0000-0000-000000000001','chat-a','Логистика',true),
 ('00000000-0000-0000-0000-000000000022','00000000-0000-0000-0000-000000000002','chat-b','Другой',true);
INSERT INTO ai_report_delivery_settings VALUES
 ('00000000-0000-0000-0000-000000000001','logistics','00000000-0000-0000-0000-000000000021',true,now());
INSERT INTO requests(id,organization_id,description,status,payment_status,shipment_date) VALUES
 ('00000000-0000-0000-0000-000000000101','00000000-0000-0000-0000-000000000001','Цепи','Новая заявка','Оплачено','2026-12-30'),
 ('00000000-0000-0000-0000-000000000102','00000000-0000-0000-0000-000000000002','Чужая','Новая заявка','Оплачено','2026-12-30');
INSERT INTO notification_queue(organization_id,event_type,platform,group_id) VALUES
 ('00000000-0000-0000-0000-000000000001','request.status_changed','telegram','old');
DO $$ BEGIN
 PERFORM run_logistics_automation('2026-12-31 07:25+09');
 IF (SELECT count(*) FROM notification_queue WHERE platform='max')<>1 THEN RAISE EXCEPTION 'critical missing'; END IF;
 PERFORM run_logistics_automation('2026-12-31 07:30+09');
 PERFORM run_logistics_automation('2026-12-31 07:35+09');
 IF (SELECT count(*) FROM notification_queue WHERE platform='max')<>2 THEN RAISE EXCEPTION 'duplicate or missing digest'; END IF;
 IF EXISTS(SELECT 1 FROM notification_queue WHERE platform='max' AND group_id<>'chat-a') THEN RAISE EXCEPTION 'wrong recipient'; END IF;
 IF (SELECT count(*) FROM notification_queue WHERE platform='telegram' AND event_type='request.status_changed')<>1 THEN RAISE EXCEPTION 'unrelated telegram modified'; END IF;
 IF EXISTS(SELECT 1 FROM notification_queue WHERE platform='telegram' AND event_type LIKE 'logistics.%') THEN RAISE EXCEPTION 'telegram duplicate'; END IF;
 IF enqueue_ai_report_max('00000000-0000-0000-0000-000000000002','logistics','test','test') THEN RAISE EXCEPTION 'unconfigured org sent'; END IF;
 IF has_function_privilege('authenticated','enqueue_ai_report_max(uuid,text,text,text)','EXECUTE') THEN RAISE EXCEPTION 'client can enqueue'; END IF;
END $$;
GRANT SELECT ON max_groups TO authenticated;
GRANT EXECUTE ON FUNCTION user_is_org_admin(uuid,uuid) TO authenticated;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000011',false);
DO $$ BEGIN
 BEGIN
  INSERT INTO ai_report_delivery_settings VALUES ('00000000-0000-0000-0000-000000000001','executive','00000000-0000-0000-0000-000000000022',true,now());
  RAISE EXCEPTION 'foreign group accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
