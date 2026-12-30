-- Pause only the affected MAX reports. Re-enable after reviewing the live selection.
UPDATE public.ai_report_delivery_settings SET enabled=false,updated_at=now()
 WHERE report_type='logistics' AND enabled;
UPDATE public.notification_queue SET status='skipped',last_error='Superseded by consolidated logistics digest'
 WHERE platform='max' AND event_type='logistics.ai_report' AND status='queued';

-- A full receipt closes the logistics obligation even if the request status is stale.
-- Defects are already processed by the receipt workflow and do not become new delays.
CREATE FUNCTION public.logistics_open_requests(p_org uuid)
RETURNS SETOF public.requests LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT r.* FROM public.requests r
 WHERE r.organization_id=p_org AND NOT coalesce(r.archived,false)
 AND btrim(coalesce(r.status,'')) IN ('В работе','Готов к отгрузке','В пути','Доставлено в ТК')
 AND NOT EXISTS (
   SELECT 1 FROM public.warehouse_request_receipts w
   WHERE w.organization_id=p_org AND w.request_id=r.id
     AND NOT EXISTS (SELECT 1 FROM public.warehouse_receipt_batches b WHERE b.organization_id=p_org AND b.request_id=r.id)
 )
 AND NOT (
   EXISTS(SELECT 1 FROM public.request_items i WHERE i.organization_id=p_org AND i.request_id=r.id)
   AND NOT EXISTS (
     SELECT 1 FROM public.request_items i WHERE i.organization_id=p_org AND i.request_id=r.id
     AND (i.quantity IS NULL OR i.quantity<=0 OR i.quantity>coalesce((
       SELECT sum(l.accepted_qty+l.defect_qty) FROM public.warehouse_receipt_batch_lines l
       JOIN public.warehouse_receipt_batches b ON b.id=l.batch_id AND b.organization_id=l.organization_id
       WHERE b.organization_id=p_org AND b.request_id=r.id AND l.request_item_id=i.id
     ),0))
   )
 )
 AND NOT (
   NOT EXISTS(SELECT 1 FROM public.request_items i WHERE i.organization_id=p_org AND i.request_id=r.id)
   AND EXISTS (
     SELECT 1 FROM public.warehouse_receipt_batches b JOIN public.warehouse_receipt_batch_lines l
       ON l.batch_id=b.id AND l.organization_id=b.organization_id
     WHERE b.organization_id=p_org AND b.request_id=r.id AND l.request_item_id IS NULL
     GROUP BY b.request_id HAVING max(l.expected_qty)>0 AND sum(l.accepted_qty+l.defect_qty)>=max(l.expected_qty)
   )
 )
$$;

-- Use each shipment's own dates and state. Legacy request dates are used only
-- when no shipment rows exist, avoiding a stale parent date overriding a delivery.
CREATE FUNCTION public.logistics_delay_details(p_org uuid,p_day date)
RETURNS TABLE(request_id uuid,description text,object_id uuid,executor text,reason text,deadline date,days_late integer)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 WITH open_requests AS (SELECT * FROM public.logistics_open_requests(p_org)),
 candidates AS (
  SELECT r.id,r.description,r.object_id,r.executor,
   CASE WHEN s.status='Ожидает погрузки' THEN 'shipment_overdue' ELSE 'delivery_overdue' END AS reason,
   CASE WHEN s.status='Ожидает погрузки' THEN s.load_date ELSE s.planned_arrival_date END AS deadline
  FROM open_requests r JOIN public.request_shipments s ON s.request_id=r.id AND s.organization_id=p_org
  WHERE s.actual_arrival_date IS NULL AND
   ((s.status='Ожидает погрузки' AND s.load_date<p_day) OR
    (s.status IN ('Загружена','В пути','Доставлено в ТК') AND s.planned_arrival_date<p_day))
  UNION ALL
  -- Legacy records have no per-shipment evidence. Only an explicitly in-transit
  -- request with a recorded dispatch and planned arrival can establish a delay.
  -- shipment_date is an actual date, never a planned shipping deadline.
  SELECT r.id,r.description,r.object_id,r.executor,'delivery_overdue',
   coalesce(r.planned_delivery_date,r.delivery_date)::date
  FROM open_requests r
  WHERE btrim(r.status)='В пути' AND r.shipment_date IS NOT NULL AND r.actual_arrival_date IS NULL
    AND NOT EXISTS(SELECT 1 FROM public.request_shipments s WHERE s.request_id=r.id AND s.organization_id=p_org)
 ), grouped AS (
  SELECT id,description,object_id,executor,reason,min(deadline) AS deadline
  FROM candidates WHERE deadline<p_day GROUP BY id,description,object_id,executor,reason
 )
 SELECT id,description,object_id,executor,reason,deadline,p_day-deadline FROM grouped
$$;
REVOKE ALL ON FUNCTION public.logistics_open_requests(uuid),public.logistics_delay_details(uuid,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.logistics_open_requests(uuid),public.logistics_delay_details(uuid,date) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.logistics_attention(p_org uuid,p_day date)
RETURNS TABLE(request_id uuid,description text,object_id uuid,reason text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT request_id,description,object_id,reason FROM public.logistics_delay_details(p_org,p_day)
 UNION
 SELECT r.id,r.description,r.object_id,f.reason
 FROM public.logistics_open_requests(p_org) r
 CROSS JOIN LATERAL (VALUES
  ('paid_unshipped', (r.payment_status IN ('Оплачено','Оплачен') OR r.payment_percentage>=100 OR r.payment_percent>=100)
    AND btrim(r.status) IN ('В работе','Готов к отгрузке') AND r.actual_arrival_date IS NULL
    AND NOT EXISTS(SELECT 1 FROM public.request_shipments s WHERE s.request_id=r.id AND s.organization_id=p_org
      AND (s.load_date IS NOT NULL AND s.status<>'Ожидает погрузки' OR s.status IN ('Загружена','В пути','Доставлено в ТК','Прибыла','Разгружена','Завершена','Доставлено')))),
  ('arrival_today', EXISTS(SELECT 1 FROM public.request_shipments s WHERE s.request_id=r.id AND s.organization_id=p_org
    AND s.planned_arrival_date=p_day AND s.actual_arrival_date IS NULL AND s.status IN ('Загружена','В пути','Доставлено в ТК'))
    OR (btrim(r.status) IN ('В пути','Доставлено в ТК') AND r.actual_arrival_date IS NULL
      AND coalesce(r.planned_delivery_date,r.delivery_date)::date=p_day
      AND NOT EXISTS(SELECT 1 FROM public.request_shipments s WHERE s.request_id=r.id AND s.organization_id=p_org))),
  ('missing_waybill', btrim(r.status) IN ('В пути','Доставлено в ТК') AND r.actual_arrival_date IS NULL
    AND nullif(btrim(r.waybill_number),'') IS NULL AND NOT EXISTS(SELECT 1 FROM public.request_shipments s
      WHERE s.request_id=r.id AND s.organization_id=p_org)),
  ('receipt_needed', r.actual_arrival_date IS NOT NULL OR EXISTS(SELECT 1 FROM public.request_shipments s
    WHERE s.request_id=r.id AND s.organization_id=p_org AND (s.actual_arrival_date IS NOT NULL OR s.status IN ('Прибыла','Разгружена'))))
 ) f(reason,active) WHERE f.active IS TRUE
$$;

CREATE FUNCTION public.build_logistics_max_digest(p_org uuid,p_day date)
RETURNS text LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 WITH entries AS (
  SELECT a.request_id,a.reason,a.description,a.object_id,r.executor,d.deadline,d.days_late,
   CASE a.reason WHEN 'shipment_overdue' THEN 'Просрочена отгрузка'
    WHEN 'delivery_overdue' THEN 'Просрочена доставка' WHEN 'paid_unshipped' THEN 'Оплачено без отгрузки'
    WHEN 'arrival_today' THEN 'Ожидается сегодня' WHEN 'missing_waybill' THEN 'Нет ТТН' ELSE 'Ожидает приёмки' END AS category,
   coalesce(o.name,'Без объекта') AS object_name
  FROM public.logistics_attention(p_org,p_day) a
  JOIN public.requests r ON r.id=a.request_id AND r.organization_id=p_org
  LEFT JOIN public.request_objects o ON o.id=a.object_id AND o.organization_id=p_org
  LEFT JOIN public.logistics_delay_details(p_org,p_day) d ON d.request_id=a.request_id AND d.reason=a.reason
  WHERE a.reason IN ('shipment_overdue','delivery_overdue','paid_unshipped','arrival_today')
 ), numbered AS (
  SELECT *,row_number() OVER(ORDER BY category,object_name,deadline NULLS LAST,request_id) AS rn,
   count(*) OVER() AS total FROM entries
 ), sections AS (
  SELECT category,object_name,string_agg(
   '• '||left(coalesce(nullif(description,''),'Заявка'),95)||' · '||left(coalesce(nullif(executor,''),'Не назначен'),45)
   ||CASE WHEN deadline IS NULL THEN '' ELSE ' · '||to_char(deadline,'DD.MM')||' (+'||days_late||' дн.)' END
   ||E'\nhttps://crssnab.com/requests?request='||request_id::text,E'\n' ORDER BY rn) AS lines
  FROM numbered WHERE rn<=8 GROUP BY category,object_name
 )
 SELECT 'Логистика · '||to_char(p_day,'DD.MM.YYYY')||E'\n'||coalesce(
   (SELECT string_agg(category||' · '||left(object_name,60)||E'\n'||lines,E'\n\n' ORDER BY category,object_name) FROM sections),
   'Критических отклонений нет.')
 ||coalesce((SELECT E'\nЕщё '||(max(total)-8)||' — https://crssnab.com/shipments' FROM numbered HAVING max(total)>8),'')
$$;
REVOKE ALL ON FUNCTION public.build_logistics_max_digest(uuid,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.build_logistics_max_digest(uuid,date) TO service_role;

CREATE OR REPLACE FUNCTION public.run_logistics_automation(p_now timestamptz DEFAULT now()) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 org record; f record; recipient uuid; inserted uuid; n integer:=0;
 local_now timestamp:=p_now AT TIME ZONE 'Asia/Yakutsk';
 day_key date:=local_now::date; label text; digest text;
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
  -- One MAX digest per organization and local day, on the first tick after 07:30.
  IF local_now::time >= '07:30'::time AND EXISTS (
    SELECT 1 FROM public.ai_report_delivery_settings s JOIN public.max_groups g
    ON g.id=s.max_group_id AND g.organization_id=s.organization_id AND g.is_active
    WHERE s.organization_id=org.id AND s.report_type='logistics' AND s.enabled
  ) THEN
   PERFORM public.enqueue_ai_report_max(org.id,'logistics',
     'logistics-digest:'||org.id::text||':'||day_key::text,
     public.build_logistics_max_digest(org.id,day_key));
  END IF;
 END LOOP;
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.run_logistics_automation(timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.run_logistics_automation(timestamptz) TO service_role;
