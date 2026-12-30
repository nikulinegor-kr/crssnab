-- Unified daily MAX report. No source business records are changed.
CREATE TABLE public.ai_executive_digest_history (
 organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
 local_day date NOT NULL,
 body text NOT NULL,
 queued_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (organization_id,local_day)
);
ALTER TABLE public.ai_executive_digest_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_executive_digest_history FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.ai_executive_digest_history TO authenticated;
GRANT ALL ON public.ai_executive_digest_history TO service_role;
CREATE POLICY executive_digest_admin_read ON public.ai_executive_digest_history
 FOR SELECT TO authenticated USING (public.user_is_org_admin(auth.uid(),organization_id));

-- Aggregate operational facts without calling a model. Only active requests can be critical.
CREATE FUNCTION public.build_executive_max_digest(p_org uuid,p_day date) RETURNS text
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 WITH active AS (
  SELECT * FROM public.requests WHERE organization_id=p_org AND NOT coalesce(archived,false)
   AND NOT coalesce(is_project,false) AND coalesce(status,'') NOT IN ('Выполнено','Доставлено','Закрыто','Отменено','Отмена','Отклонено')
 ), late AS (
  SELECT * FROM public.logistics_delay_details(p_org,p_day)
 ), lines AS (
  SELECT 1 AS seq,'Критические проблемы' AS section,coalesce(o.name,'Без объекта') AS obj,
   left(coalesce(d.description,'Заявка'),85)||' · '||left(coalesce(nullif(d.executor,''),'Не назначен'),35)
    ||' · +'||d.days_late||' дн. · https://crssnab.com/requests?request='||d.request_id AS line
  FROM late d LEFT JOIN public.request_objects o ON o.id=d.object_id AND o.organization_id=p_org
  UNION ALL
  SELECT 2,'Закупки',coalesce(o.name,'Без объекта'),left(r.description,100)||' · '||r.status
   ||' · https://crssnab.com/requests?request='||r.id
  FROM active r LEFT JOIN public.request_objects o ON o.id=r.object_id AND o.organization_id=p_org
  WHERE r.created_at >= (p_day::timestamp AT TIME ZONE 'Asia/Yakutsk')-interval '1 day'
    AND (r.status='Новая заявка' OR lower(coalesce(r.priority,'')) LIKE '%авар%')
  UNION ALL
  SELECT 3,'Финансы',coalesce(o.name,'Без объекта'),left(r.description,90)||' · остаток '
    ||round((coalesce(r.amount,0)+coalesce(r.amount_2,0)+coalesce(r.amount_3,0))*(100-least(100,greatest(0,r.payment_percent)))/100,2)
    ||' ₽ · https://crssnab.com/requests?request='||r.id
  FROM active r LEFT JOIN public.request_objects o ON o.id=r.object_id AND o.organization_id=p_org
  WHERE r.payment_percent IS NOT NULL AND r.payment_percent<100
    AND coalesce(r.amount,0)+coalesce(r.amount_2,0)+coalesce(r.amount_3,0)>0
    AND lower(coalesce(r.priority,'')) IN ('аварийно','приоритетно')
  UNION ALL
  SELECT 4,'Логистика',coalesce(o.name,'Без объекта'),
   CASE a.reason WHEN 'paid_unshipped' THEN 'Оплачено без отгрузки' ELSE 'Ожидается сегодня' END
   ||' · '||left(a.description,90)||' · https://crssnab.com/requests?request='||a.request_id
  FROM public.logistics_attention(p_org,p_day) a LEFT JOIN public.request_objects o ON o.id=a.object_id AND o.organization_id=p_org
  WHERE a.reason IN ('paid_unshipped','arrival_today')
  UNION ALL
  SELECT 5,'Сотрудники',coalesce(t.assignee_name,'Не назначен'),
   left(t.title,90)||' · срок '||to_char(t.due_date,'DD.MM')||' · /tasks'
  FROM public.planner_tasks t WHERE t.organization_id=p_org AND t.archived_at IS NULL
   AND NOT coalesce(t.hidden_auto,false) AND NOT coalesce(t.is_private,false) AND t.status<>'done' AND t.due_date::date<p_day
  UNION ALL
  SELECT 6,'Объекты',o.name, count(*)::text||' активных заявок, аварийных '
    ||count(*) FILTER(WHERE lower(coalesce(r.priority,'')) LIKE '%авар%')::text
    ||' · проверить сроки · https://crssnab.com/analytics/objects'
  FROM active r JOIN public.request_objects o ON o.id=r.object_id AND o.organization_id=p_org
  GROUP BY o.id,o.name
  HAVING count(*) FILTER(WHERE lower(coalesce(r.priority,'')) LIKE '%авар%')>0
  UNION ALL
  SELECT 7,'Рекомендации руководителю','Логистика',
   'Уточнить сроки у ответственных по просроченным поставкам · https://crssnab.com/shipments'
  WHERE EXISTS(SELECT 1 FROM late)
  UNION ALL
  SELECT 7,'Рекомендации руководителю','Команда',
   'Проверить просроченные задачи · https://crssnab.com/tasks'
  WHERE EXISTS(SELECT 1 FROM public.planner_tasks t WHERE t.organization_id=p_org
    AND t.archived_at IS NULL AND NOT coalesce(t.hidden_auto,false) AND NOT coalesce(t.is_private,false)
    AND t.status<>'done' AND t.due_date::date<p_day)
 ), ranked AS (
  SELECT *,row_number() OVER(PARTITION BY seq ORDER BY obj,line) rn,count(*) OVER(PARTITION BY seq) total FROM lines
 ), sections AS (
  SELECT seq,section,string_agg('• '||obj||' · '||line,E'\n' ORDER BY rn)
   ||CASE WHEN max(total)>3 THEN E'\nЕщё '||(max(total)-3)::text||' · https://crssnab.com' ELSE '' END AS body
  FROM ranked WHERE rn<=3 GROUP BY seq,section
 )
 SELECT 'Руководителю · '||to_char(p_day,'DD.MM.YYYY')||E'\n'||
 coalesce((SELECT string_agg(section||E'\n'||body,E'\n\n' ORDER BY seq) FROM sections),
 'Критических отклонений по доступным данным нет.')
$$;
REVOKE ALL ON FUNCTION public.build_executive_max_digest(uuid,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.build_executive_max_digest(uuid,date) TO service_role;

CREATE FUNCTION public.run_executive_automation(p_now timestamptz DEFAULT now()) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s record; d date:=(p_now AT TIME ZONE 'Asia/Yakutsk')::date; body text; k text;
BEGIN
 IF (p_now AT TIME ZONE 'Asia/Yakutsk')::time<time '07:30' THEN RETURN; END IF;
 FOR s IN SELECT x.organization_id FROM public.ai_report_delivery_settings x
  JOIN public.max_groups g ON g.id=x.max_group_id AND g.organization_id=x.organization_id AND g.is_active
  WHERE x.report_type='executive' AND x.enabled
 LOOP
  k:='executive-digest:'||s.organization_id::text||':'||d::text;
  IF EXISTS(SELECT 1 FROM public.crm_automation_events WHERE organization_id=s.organization_id AND agent='ai-report-max' AND event_key=k)
   THEN CONTINUE; END IF;
  body:=public.build_executive_max_digest(s.organization_id,d);
  IF public.enqueue_ai_report_max(s.organization_id,'executive',k,body) THEN
   INSERT INTO public.ai_executive_digest_history(organization_id,local_day,body)
    VALUES(s.organization_id,d,body) ON CONFLICT DO NOTHING;
  END IF;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.run_executive_automation(timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.run_executive_automation(timestamptz) TO service_role;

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
  IF local_now::time >= '07:30'::time AND NOT EXISTS (SELECT 1 FROM public.ai_report_delivery_settings e JOIN public.max_groups eg
      ON eg.id=e.max_group_id AND eg.organization_id=e.organization_id AND eg.is_active
      WHERE e.organization_id=org.id AND e.report_type='executive' AND e.enabled) AND EXISTS (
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

-- Consolidate using the already selected logistics chat; keep other channels unchanged.
INSERT INTO public.ai_report_delivery_settings(organization_id,report_type,max_group_id,enabled)
 SELECT organization_id,'executive',max_group_id,true FROM public.ai_report_delivery_settings
 WHERE report_type='logistics' AND enabled AND max_group_id IS NOT NULL
 ON CONFLICT(organization_id,report_type) DO NOTHING;
-- Preserve an existing executive destination when present; otherwise use logistics.
UPDATE public.ai_report_delivery_settings e SET enabled=true,max_group_id=coalesce(e.max_group_id,l.max_group_id),updated_at=now()
 FROM public.ai_report_delivery_settings l
 WHERE e.organization_id=l.organization_id AND e.report_type='executive' AND l.report_type='logistics'
  AND l.enabled AND l.max_group_id IS NOT NULL AND NOT e.enabled;
UPDATE public.notification_queue q SET status='skipped',last_error='Replaced by unified executive digest'
 WHERE q.platform='max' AND q.event_type='logistics.ai_report' AND q.status='queued'
  AND EXISTS(SELECT 1 FROM public.ai_report_delivery_settings e WHERE e.organization_id=q.organization_id
    AND e.report_type='executive' AND e.enabled);
-- Do not deliver an unscheduled catch-up message on release day.
INSERT INTO public.crm_automation_events(organization_id,agent,event_key)
 SELECT organization_id,'ai-report-max','executive-digest:'||organization_id::text||':'||
  (now() AT TIME ZONE 'Asia/Yakutsk')::date::text
 FROM public.ai_report_delivery_settings WHERE report_type='executive' AND enabled
  AND (now() AT TIME ZONE 'Asia/Yakutsk')::time>=time '07:30' ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.tick_crm_automation() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE hook text; base text;
BEGIN
 PERFORM public.run_logistics_automation();
 PERFORM public.run_executive_automation();
 SELECT value INTO hook FROM app_private.config WHERE key='crm_automation_hook';
 SELECT value INTO base FROM app_private.config WHERE key='functions_base_url';
 IF hook IS NOT NULL AND base IS NOT NULL AND EXISTS(SELECT 1 FROM public.notification_queue WHERE status='queued' AND next_attempt_at<=now()) THEN
  PERFORM net.http_post(url:=base||'/crm-automation-tick',
   headers:=jsonb_build_object('Content-Type','application/json','x-automation-hook',hook),body:='{}'::jsonb);
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.tick_crm_automation() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.tick_crm_automation() TO service_role;

-- Provenance survives the existing report editor's row replacement.
CREATE TABLE public.agent_expense_transfers (
 organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
 report_id uuid NOT NULL REFERENCES public.agent_report_data(id) ON DELETE CASCADE,
 request_id uuid NOT NULL REFERENCES public.requests(id) ON DELETE CASCADE,
 created_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(report_id,request_id)
);
ALTER TABLE public.agent_expense_transfers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.agent_expense_transfers FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.agent_expense_transfers TO authenticated;
GRANT ALL ON public.agent_expense_transfers TO service_role;
CREATE POLICY agent_transfer_read ON public.agent_expense_transfers FOR SELECT TO authenticated
 USING(public.crss_report_access(organization_id));

CREATE FUNCTION public.preview_agent_expense_transfer(p_report uuid,p_requests uuid[]) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE rep public.agent_report_data%ROWTYPE; result jsonb;
BEGIN
 SELECT * INTO rep FROM public.agent_report_data WHERE id=p_report;
 IF NOT FOUND OR NOT public.crss_report_access(rep.organization_id)
  OR NOT public.user_can_read_org_requests(_org_id=>rep.organization_id,_user_id=>auth.uid()) THEN
  RAISE insufficient_privilege USING MESSAGE='Нет доступа к отчёту или заявкам';
 END IF;
 IF p_requests IS NULL OR cardinality(p_requests) NOT BETWEEN 1 AND 100 THEN
  RAISE invalid_parameter_value USING MESSAGE='Выберите от 1 до 100 заявок';
 END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',r.id,'description',r.description,'contractor',r.contractor,
  'invoices',concat_ws(', ',nullif(btrim(r.invoice_number),''),nullif(btrim(r.invoice_number_2),''),nullif(btrim(r.invoice_number_3),'')),
  'amount',coalesce(r.amount,0)+coalesce(r.amount_2,0)+coalesce(r.amount_3,0),
  'status',CASE
   WHEN EXISTS(SELECT 1 FROM public.agent_expense_transfers t WHERE t.report_id=p_report AND t.request_id=r.id) THEN 'already_transferred'
   WHEN coalesce(r.shipment_date,r.delivery_date) IS NULL OR coalesce(r.shipment_date,r.delivery_date)<rep.period_start
     OR coalesce(r.shipment_date,r.delivery_date)>rep.period_end THEN 'outside_period'
   WHEN nullif(btrim(r.invoice_number),'') IS NULL OR nullif(btrim(r.contractor),'') IS NULL
     OR coalesce(r.amount,0)+coalesce(r.amount_2,0)+coalesce(r.amount_3,0)<=0 THEN 'missing_data'
   WHEN EXISTS(SELECT 1 FROM public.agent_report_rows a WHERE a.report_id=p_report
     AND lower(btrim(coalesce(a.contractor,'')))=lower(btrim(r.contractor))
     AND EXISTS(SELECT 1 FROM unnest(ARRAY[r.invoice_number,r.invoice_number_2,r.invoice_number_3]) n
       WHERE nullif(btrim(n),'') IS NOT NULL AND EXISTS(
        SELECT 1 FROM regexp_split_to_table(coalesce(a.invoice_number,''),',') x WHERE lower(btrim(x))=lower(btrim(n))
       ))) THEN 'duplicate'
   ELSE 'ready' END) ORDER BY r.description),'[]'::jsonb) INTO result
 FROM public.requests r WHERE r.organization_id=rep.organization_id AND r.id=ANY(p_requests) AND NOT coalesce(r.is_project,false);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.preview_agent_expense_transfer(uuid,uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.preview_agent_expense_transfer(uuid,uuid[]) TO authenticated;

CREATE FUNCTION public.apply_agent_expense_transfer(p_report uuid,p_requests uuid[]) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE preview jsonb; item jsonb; n integer:=0; next_number integer; org uuid;
BEGIN
 -- Serialize transfers to the same report, then recompute the preview.
 SELECT organization_id INTO org FROM public.agent_report_data WHERE id=p_report FOR UPDATE;
 IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
 preview:=public.preview_agent_expense_transfer(p_report,p_requests);
 SELECT coalesce(max(row_number),0) INTO next_number FROM public.agent_report_rows WHERE report_id=p_report;
 FOR item IN SELECT value FROM jsonb_array_elements(preview) WHERE value->>'status'='ready' LOOP
  next_number:=next_number+1;
  INSERT INTO public.agent_report_rows(report_id,row_number,tmc,contractor,invoice_number,amount)
   VALUES(p_report,next_number,item->>'description',item->>'contractor',item->>'invoices',(item->>'amount')::numeric);
  INSERT INTO public.agent_expense_transfers(organization_id,report_id,request_id,created_by)
   VALUES(org,p_report,(item->>'id')::uuid,auth.uid());
  n:=n+1;
 END LOOP;
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.apply_agent_expense_transfer(uuid,uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.apply_agent_expense_transfer(uuid,uuid[]) TO authenticated;

-- Explicit, documented cost facts complement the legacy request-level payment percentage.
CREATE TABLE public.crm_cost_entries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
 request_id uuid NOT NULL REFERENCES public.requests(id) ON DELETE RESTRICT,
 kind text NOT NULL CHECK(kind IN ('payment','logistics','additional','refund','adjustment')),
 invoice_slot smallint CHECK(invoice_slot BETWEEN 1 AND 3),
 amount numeric(16,2) NOT NULL CHECK(amount<>0),
 entry_date date NOT NULL,
 reference text NOT NULL CHECK(length(btrim(reference)) BETWEEN 1 AND 200),
 created_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(kind='adjustment' OR amount>0),
 CHECK(kind<>'payment' OR invoice_slot IS NOT NULL),
 UNIQUE(organization_id,request_id,kind,reference)
);
CREATE INDEX crm_cost_entries_org_date ON public.crm_cost_entries(organization_id,entry_date);
ALTER TABLE public.crm_cost_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.crm_cost_entries FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.crm_cost_entries TO authenticated;
GRANT ALL ON public.crm_cost_entries TO service_role;
CREATE POLICY cost_read ON public.crm_cost_entries FOR SELECT TO authenticated
 USING(public.crss_report_access(organization_id) AND public.user_can_read_org_requests(_org_id=>organization_id,_user_id=>auth.uid()));
CREATE POLICY cost_insert ON public.crm_cost_entries FOR INSERT TO authenticated
 WITH CHECK(public.user_is_org_admin(auth.uid(),organization_id) AND created_by=auth.uid()
  AND EXISTS(SELECT 1 FROM public.requests r WHERE r.id=request_id AND r.organization_id=crm_cost_entries.organization_id));
