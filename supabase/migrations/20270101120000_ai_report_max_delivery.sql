-- Prevent pending legacy logistics digests from being sent to Telegram after cutover.
UPDATE public.notification_queue SET status='skipped',last_error='Logistics reports moved to MAX'
 WHERE event_type='logistics.daily_brief' AND platform='telegram' AND status='queued';

-- Organization-scoped destinations for automated AI reports.
CREATE TABLE public.ai_report_delivery_settings (
 organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
 report_type text NOT NULL CHECK(report_type IN ('logistics','executive')),
 max_group_id uuid REFERENCES public.max_groups(id) ON DELETE SET NULL,
 enabled boolean NOT NULL DEFAULT false,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(organization_id,report_type)
);
ALTER TABLE public.ai_report_delivery_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_report_delivery_settings FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.ai_report_delivery_settings TO authenticated,service_role;
CREATE POLICY report_admin ON public.ai_report_delivery_settings FOR ALL TO authenticated
 USING(public.user_is_org_admin(auth.uid(),organization_id))
 WITH CHECK(public.user_is_org_admin(auth.uid(),organization_id) AND
  (max_group_id IS NULL OR EXISTS(SELECT 1 FROM public.max_groups g WHERE g.id=max_group_id AND g.organization_id=ai_report_delivery_settings.organization_id AND g.is_active)));

-- Serialize per event using the existing automation journal. Queue only MAX.
CREATE FUNCTION public.enqueue_ai_report_max(p_org uuid,p_type text,p_key text,p_text text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE dest record; event_id uuid;
BEGIN
 SELECT g.group_id,g.group_name INTO dest FROM public.ai_report_delivery_settings s
 JOIN public.max_groups g ON g.id=s.max_group_id AND g.organization_id=s.organization_id AND g.is_active
 WHERE s.organization_id=p_org AND s.report_type=p_type AND s.enabled;
 IF NOT FOUND THEN RETURN false; END IF;
 INSERT INTO public.crm_automation_events(organization_id,agent,event_key)
 VALUES(p_org,'ai-report-max',p_key) ON CONFLICT DO NOTHING RETURNING id INTO event_id;
 IF event_id IS NULL THEN RETURN false; END IF;
 INSERT INTO public.notification_queue(organization_id,event_type,entity_type,entity_id,platform,group_id,group_name,payload,dedup_key)
 VALUES(p_org,p_type||'.ai_report','organization',p_org::text,'max',dest.group_id,dest.group_name,
  jsonb_build_object('text',replace(replace(replace(left(p_text,3500),'&','&amp;'),'<','&lt;'),'>','&gt;')),p_key);
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.enqueue_ai_report_max(uuid,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_ai_report_max(uuid,text,text,text) TO service_role;

CREATE OR REPLACE FUNCTION public.run_logistics_automation(p_now timestamptz DEFAULT now()) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 org record; f record; recipient uuid; inserted uuid; n integer:=0;
 local_now timestamp:=p_now AT TIME ZONE 'Asia/Yakutsk';
 day_key date:=local_now::date; label text; digest text;
BEGIN
 FOR org IN SELECT id FROM public.organizations LOOP
  FOR f IN SELECT * FROM public.logistics_attention(org.id,day_key) LOOP
   IF f.reason IN ('shipment_overdue','delivery_overdue') THEN
    PERFORM public.enqueue_ai_report_max(org.id,'logistics',
      'logistics-critical:'||f.request_id::text||':'||f.reason||':'||day_key::text,
      CASE WHEN f.reason='shipment_overdue' THEN 'Критическая задержка отгрузки' ELSE 'Критическая задержка доставки' END
        ||E'\n'||coalesce(f.description,'Заявка'));
   END IF;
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
   IF EXISTS(SELECT 1 FROM public.ai_report_delivery_settings s JOIN public.max_groups g ON g.id=s.max_group_id AND g.organization_id=s.organization_id AND g.is_active WHERE s.organization_id=org.id AND s.report_type='logistics' AND s.enabled) THEN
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
     PERFORM public.enqueue_ai_report_max(org.id,'logistics',
       'logistics-digest:'||org.id::text||':'||day_key::text,
       'Логистика · '||to_char(day_key,'DD.MM.YYYY')||E'\n'||coalesce(nullif(digest,''),'Проблемных поставок нет.'));
    END IF;
   END IF;
  END IF;
 END LOOP;
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.run_logistics_automation(timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.run_logistics_automation(timestamptz) TO service_role;

