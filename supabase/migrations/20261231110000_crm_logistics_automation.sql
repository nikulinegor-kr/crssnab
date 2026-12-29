-- Durable, idempotent automation journal shared by future CRM agents.
CREATE TABLE public.crm_automation_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
 agent text NOT NULL, event_key text NOT NULL, entity_id uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(organization_id,agent,event_key)
);
ALTER TABLE public.crm_automation_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.crm_automation_events FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.crm_automation_events TO authenticated;
GRANT ALL ON public.crm_automation_events TO service_role;
CREATE POLICY automation_admin_read ON public.crm_automation_events FOR SELECT TO authenticated
 USING (public.user_is_org_admin(auth.uid(),organization_id));

-- A single source for scheduler and authenticated read-only logistics views.
CREATE FUNCTION public.logistics_attention(p_org uuid,p_day date)
RETURNS TABLE(request_id uuid,description text,object_id uuid,reason text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT r.id,r.description,r.object_id,flag.reason
 FROM public.requests r
 CROSS JOIN LATERAL (VALUES
  ('paid_unshipped', (r.payment_status IN ('Оплачено','Оплачен') OR r.payment_percentage>=100 OR r.payment_percent>=100)
    AND r.status NOT IN ('В пути','Доставлено в ТК','Доставлено','Закрыто','Отменено','Выполнено')
    AND NOT EXISTS(SELECT 1 FROM public.request_shipments s WHERE s.request_id=r.id AND s.organization_id=p_org
      AND (s.load_date IS NOT NULL OR s.status IN ('Загружена','В пути','Прибыла','Разгружена','Завершена','Доставлено','Доставлено в ТК')))),
  ('shipment_overdue', (r.shipment_date::date<p_day AND r.status NOT IN ('В пути','Доставлено в ТК','Доставлено','Закрыто','Отменено','Выполнено')
    AND NOT EXISTS(SELECT 1 FROM public.request_shipments s WHERE s.request_id=r.id AND s.organization_id=p_org
      AND (s.load_date IS NOT NULL OR s.status IN ('Загружена','В пути','Прибыла','Разгружена','Завершена'))))
    OR EXISTS(SELECT 1 FROM public.request_shipments s WHERE s.request_id=r.id AND s.organization_id=p_org
      AND s.load_date<p_day AND s.status='Ожидает погрузки')),
  ('delivery_overdue', (coalesce(r.planned_delivery_date,r.delivery_date)::date<p_day AND r.actual_arrival_date IS NULL
    AND r.status IN ('В пути','Доставлено в ТК')) OR EXISTS(SELECT 1 FROM public.request_shipments s
     WHERE s.request_id=r.id AND s.organization_id=p_org AND s.planned_arrival_date<p_day
     AND s.actual_arrival_date IS NULL AND s.status IN ('В пути','Доставлено в ТК'))),
  ('arrival_today', (coalesce(r.planned_delivery_date,r.delivery_date)::date=p_day AND r.actual_arrival_date IS NULL
    AND r.status IN ('В пути','Доставлено в ТК')) OR EXISTS(SELECT 1 FROM public.request_shipments s
     WHERE s.request_id=r.id AND s.organization_id=p_org AND s.planned_arrival_date=p_day
     AND s.actual_arrival_date IS NULL AND s.status IN ('В пути','Доставлено в ТК'))),
  ('missing_waybill', r.status IN ('В пути','Доставлено в ТК') AND nullif(btrim(r.waybill_number),'') IS NULL
    AND NOT EXISTS(SELECT 1 FROM public.request_shipments s WHERE s.request_id=r.id AND s.organization_id=p_org AND nullif(btrim(s.waybill_number),'') IS NOT NULL)),
  ('receipt_needed', (r.actual_arrival_date IS NOT NULL OR EXISTS(SELECT 1 FROM public.request_shipments s
    WHERE s.request_id=r.id AND s.organization_id=p_org AND (s.actual_arrival_date IS NOT NULL OR s.status IN ('Прибыла','Разгружена'))))
    AND r.status<>'Доставлено' AND NOT EXISTS(SELECT 1 FROM public.warehouse_receipt_batches b WHERE b.request_id=r.id AND b.organization_id=p_org))
 ) AS flag(reason,active)
 WHERE r.organization_id=p_org AND coalesce(r.archived,false)=false
 AND r.status NOT IN ('Закрыто','Отменено','Выполнено') AND flag.active IS TRUE
$$;
REVOKE ALL ON FUNCTION public.logistics_attention(uuid,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.logistics_attention(uuid,date) TO authenticated,service_role;

-- Planned arrivals and possible consolidation use only recorded routes and dates.
CREATE FUNCTION public.logistics_planning(p_org uuid,p_day date)
RETURNS TABLE(kind text,object_id uuid,route text,planned_date date,request_count bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 WITH planned AS (
  SELECT s.request_id,r.object_id,s.planned_arrival_date AS arrival,
    nullif(btrim(s.origin_city),'') AS origin,nullif(btrim(s.destination_city),'') AS destination,
    nullif(btrim(s.transport_company),'') AS carrier,s.status
  FROM public.request_shipments s JOIN public.requests r ON r.id=s.request_id AND r.organization_id=s.organization_id
  WHERE s.organization_id=p_org AND NOT coalesce(r.archived,false)
    AND r.status NOT IN ('Закрыто','Отменено','Выполнено')
 )
 SELECT 'arrival',p.object_id,NULL::text,p.arrival,count(DISTINCT p.request_id)
 FROM planned p WHERE p.arrival BETWEEN p_day AND p_day+7 AND p.status IN ('В пути','Доставлено в ТК','Загружена')
 GROUP BY p.object_id,p.arrival
 UNION ALL
 SELECT 'consolidation',NULL::uuid,p.origin||' → '||p.destination||' · '||p.carrier,p.arrival,count(DISTINCT p.request_id)
 FROM planned p WHERE p.arrival BETWEEN p_day AND p_day+7 AND p.status='Ожидает погрузки'
   AND p.origin IS NOT NULL AND p.destination IS NOT NULL AND p.carrier IS NOT NULL
 GROUP BY p.origin,p.destination,p.carrier,p.arrival HAVING count(DISTINCT p.request_id)>1
$$;
REVOKE ALL ON FUNCTION public.logistics_planning(uuid,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.logistics_planning(uuid,date) TO authenticated,service_role;

CREATE FUNCTION public.run_logistics_automation(p_now timestamptz DEFAULT now()) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 org record; f record; recipient uuid; inserted uuid; n integer:=0;
 local_now timestamp:=p_now AT TIME ZONE 'Asia/Yakutsk';
 day_key date:=local_now::date; label text; digest text; chat text;
BEGIN
 FOR org IN SELECT id FROM public.organizations LOOP
  FOR f IN SELECT * FROM public.logistics_attention(org.id,day_key) LOOP
   label:=CASE f.reason WHEN 'paid_unshipped' THEN 'Оплачено, отгрузка не подтверждена'
    WHEN 'shipment_overdue' THEN 'Просрочена отгрузка' WHEN 'delivery_overdue' THEN 'Просрочена доставка'
    WHEN 'arrival_today' THEN 'Ожидается прибытие сегодня' WHEN 'missing_waybill' THEN 'Не указан номер ТТН'
    ELSE 'Прибытие отмечено, проверьте приёмку' END;
   inserted:=NULL;
   INSERT INTO public.crm_automation_events(organization_id,agent,event_key,entity_id)
    VALUES(org.id,'logistics',f.request_id::text||':'||f.reason||':'||day_key::text,f.request_id)
    ON CONFLICT DO NOTHING RETURNING id INTO inserted;
   IF inserted IS NULL THEN CONTINUE; END IF;
   -- Only notify an unambiguous active member, otherwise active organization admins.
   SELECT CASE WHEN count(DISTINCT p.id)=1 THEN min(p.id::text)::uuid ELSE NULL END INTO recipient
   FROM public.requests r JOIN public.profiles p ON lower(btrim(p.full_name))=lower(btrim(r.executor))
   JOIN public.user_organizations m ON m.user_id=p.id AND m.organization_id=org.id AND m.is_active
   WHERE r.id=f.request_id AND r.organization_id=org.id;
   IF recipient IS NOT NULL THEN
    INSERT INTO public.notifications(user_id,organization_id,type,title,message,link)
    VALUES(recipient,org.id,'logistics_attention',label,coalesce(f.description,'Заявка'),'/requests?request='||f.request_id::text);
   ELSE
    INSERT INTO public.notifications(user_id,organization_id,type,title,message,link)
    SELECT m.user_id,org.id,'logistics_attention',label,coalesce(f.description,'Заявка'),'/requests?request='||f.request_id::text
    FROM public.user_organizations m WHERE m.organization_id=org.id AND m.is_active AND m.role IN ('owner','admin');
   END IF;
   n:=n+1;
  END LOOP;
  -- At the first tick after 07:30 local time; persistent key prevents repeat delivery.
  IF local_now::time>='07:30'::time THEN
   SELECT deadline_chat_id INTO chat FROM public.telegram_settings WHERE organization_id=org.id;
   IF nullif(btrim(chat),'') IS NOT NULL THEN
    inserted:=NULL;
    INSERT INTO public.crm_automation_events(organization_id,agent,event_key)
     VALUES(org.id,'logistics','digest:'||day_key::text) ON CONFLICT DO NOTHING RETURNING id INTO inserted;
    IF inserted IS NOT NULL THEN
     SELECT string_agg(x.label||': '||x.cnt::text,E'\n' ORDER BY x.label) INTO digest FROM (
      SELECT CASE a.reason WHEN 'paid_unshipped' THEN 'Оплаченные без отгрузки'
       WHEN 'shipment_overdue' THEN 'Просроченные отгрузки' WHEN 'delivery_overdue' THEN 'Просроченные доставки'
       WHEN 'arrival_today' THEN 'Прибытие сегодня' WHEN 'missing_waybill' THEN 'Без ТТН'
       ELSE 'Ожидают приёмки' END AS label,count(*) AS cnt
      FROM public.logistics_attention(org.id,day_key) a GROUP BY a.reason
     ) x;
     -- Include the most affected objects, without exposing document or bank details.
     SELECT concat_ws(E'\n',digest,string_agg(line,E'\n' ORDER BY cnt DESC,line)) INTO digest FROM (
       SELECT coalesce(o.name,'Без объекта')||' · проблемных заявок: '||count(DISTINCT a.request_id)::text AS line,
        count(DISTINCT a.request_id) AS cnt
       FROM public.logistics_attention(org.id,day_key) a
       LEFT JOIN public.request_objects o ON o.id=a.object_id AND o.organization_id=org.id
       GROUP BY o.name,a.object_id ORDER BY count(DISTINCT a.request_id) DESC LIMIT 8
     ) objects;
     INSERT INTO public.notification_queue(organization_id,event_type,entity_type,entity_id,platform,group_id,payload,dedup_key)
     VALUES(org.id,'logistics.daily_brief','organization',org.id::text,'telegram',chat,
       jsonb_build_object('text',replace(replace(replace('Логистика · '||to_char(day_key,'DD.MM.YYYY')||E'\n'||coalesce(nullif(digest,''),'Проблемных поставок нет.'),'&','&amp;'),'<','&lt;'),'>','&gt;')),
       'logistics-digest:'||org.id::text||':'||day_key::text);
    END IF;
   END IF;
  END IF;
 END LOOP;
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.run_logistics_automation(timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.run_logistics_automation(timestamptz) TO service_role;

-- Invoke the existing notification worker through a separately verified scheduler hook.
INSERT INTO app_private.config(key,value) VALUES('crm_automation_hook',encode(extensions.gen_random_bytes(32),'hex'))
 ON CONFLICT (key) DO NOTHING;
CREATE FUNCTION public.verify_crm_automation_hook(candidate text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(length(candidate)=64 AND candidate=(SELECT value FROM app_private.config WHERE key='crm_automation_hook'),false)
$$;
REVOKE ALL ON FUNCTION public.verify_crm_automation_hook(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.verify_crm_automation_hook(text) TO service_role;

CREATE FUNCTION public.tick_crm_automation() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE hook text; base text;
BEGIN
 PERFORM public.run_logistics_automation();
 SELECT value INTO hook FROM app_private.config WHERE key='crm_automation_hook';
 SELECT value INTO base FROM app_private.config WHERE key='functions_base_url';
 IF hook IS NOT NULL AND base IS NOT NULL AND EXISTS(SELECT 1 FROM public.notification_queue WHERE status='queued' AND next_attempt_at<=now()) THEN
  PERFORM net.http_post(url:=base||'/crm-automation-tick',
    headers:=jsonb_build_object('Content-Type','application/json','x-automation-hook',hook),body:='{}'::jsonb);
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.tick_crm_automation() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.tick_crm_automation() TO service_role;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_extension WHERE extname='pg_cron') OR NOT EXISTS(SELECT 1 FROM pg_extension WHERE extname='pg_net') THEN
  RAISE EXCEPTION 'pg_cron and pg_net are required for CRM automation';
 END IF;
 IF EXISTS(SELECT 1 FROM pg_extension WHERE extname='pg_cron') THEN
  PERFORM cron.unschedule('crm-logistics-automation') WHERE EXISTS(SELECT 1 FROM cron.job WHERE jobname='crm-logistics-automation');
  PERFORM cron.schedule('crm-logistics-automation','*/5 * * * *','SELECT public.tick_crm_automation()');
 END IF;
END $$;
