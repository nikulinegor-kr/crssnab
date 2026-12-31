-- Additive procurement workspace. No existing requests, notifications or documents are rewritten.
CREATE TABLE public.procurement_mail_settings (
 organization_id uuid PRIMARY KEY REFERENCES public.organizations(id),
 signature text NOT NULL DEFAULT '' CHECK(length(signature)<=1000),
 card_path text CHECK(card_path IS NULL OR (card_path LIKE organization_id::text||'/%' AND card_path ~ '[.]pdf$')),
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.procurement_mail_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.procurement_mail_settings FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.procurement_mail_settings TO authenticated;
GRANT ALL ON public.procurement_mail_settings TO service_role;
CREATE POLICY procurement_mail_settings_read ON public.procurement_mail_settings FOR SELECT TO authenticated
 USING (public.user_has_org_access(auth.uid(),organization_id));
CREATE POLICY procurement_mail_settings_admin ON public.procurement_mail_settings FOR ALL TO authenticated
 USING (public.user_is_org_admin(auth.uid(),organization_id))
 WITH CHECK (public.user_is_org_admin(auth.uid(),organization_id));

INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 VALUES('procurement-company-cards','procurement-company-cards',false,5242880,ARRAY['application/pdf'])
 ON CONFLICT(id) DO NOTHING;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM storage.buckets WHERE id='procurement-company-cards' AND public) THEN RAISE EXCEPTION 'Company card bucket must be private'; END IF; END $$;
CREATE POLICY procurement_card_admin_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (
 bucket_id='procurement-company-cards' AND EXISTS(SELECT 1 FROM public.organizations o
 WHERE o.id::text=(storage.foldername(name))[1] AND public.user_is_org_admin(auth.uid(),o.id))
);
CREATE POLICY procurement_card_member_read ON storage.objects FOR SELECT TO authenticated USING (
 bucket_id='procurement-company-cards' AND EXISTS(SELECT 1 FROM public.organizations o
 WHERE o.id::text=(storage.foldername(name))[1] AND public.user_has_org_access(auth.uid(),o.id))
);

CREATE TABLE public.procurement_mail_messages (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organization_id uuid NOT NULL REFERENCES public.organizations(id),
 operation_key uuid NOT NULL,
 request_ids uuid[] NOT NULL CHECK(cardinality(request_ids) BETWEEN 1 AND 20),
 supplier_id uuid NOT NULL REFERENCES public.suppliers(id),
 recipient text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('quote','invoice')),
 subject text NOT NULL,
 body text NOT NULL,
 card_path text NOT NULL,
 state text NOT NULL CHECK(state IN ('sending','sent','unknown')),
 gmail_message_id text,
 gmail_thread_id text,
 created_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 sent_at timestamptz,
 UNIQUE(organization_id,operation_key)
);
CREATE INDEX procurement_mail_messages_org_created ON public.procurement_mail_messages(organization_id,created_at DESC);
ALTER TABLE public.procurement_mail_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.procurement_mail_messages FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.procurement_mail_messages TO authenticated;
GRANT ALL ON public.procurement_mail_messages TO service_role;
CREATE POLICY procurement_mail_read ON public.procurement_mail_messages FOR SELECT TO authenticated USING (
 public.user_has_org_access(auth.uid(),organization_id)
 AND public.user_has_permission(auth.uid(),organization_id,'crm.requests')
 AND public.user_has_permission(auth.uid(),organization_id,'erp.suppliers')
 AND NOT EXISTS(SELECT 1 FROM unnest(request_ids) x(id) WHERE NOT EXISTS(
  SELECT 1 FROM public.requests r WHERE r.id=x.id AND r.organization_id=procurement_mail_messages.organization_id))
);

-- Planned demand is separate from a request until the user elects to create one.
CREATE TABLE public.procurement_material_needs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organization_id uuid NOT NULL REFERENCES public.organizations(id),
 object_id uuid NOT NULL REFERENCES public.request_objects(id),
 product_id uuid NOT NULL REFERENCES public.warehouse_products(id),
 quantity numeric NOT NULL CHECK(quantity>0),
 needed_by date NOT NULL,
 lead_days integer NOT NULL DEFAULT 0 CHECK(lead_days BETWEEN 0 AND 3650),
 created_by uuid NOT NULL DEFAULT auth.uid(),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX procurement_needs_org_date ON public.procurement_material_needs(organization_id,needed_by);
ALTER TABLE public.procurement_material_needs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.procurement_material_needs FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.procurement_material_needs TO authenticated;
GRANT ALL ON public.procurement_material_needs TO service_role;
CREATE POLICY procurement_needs_read ON public.procurement_material_needs FOR SELECT TO authenticated USING (
 public.user_has_org_access(auth.uid(),organization_id)
 AND public.user_has_permission(auth.uid(),organization_id,'crm.requests')
 AND public.user_has_permission(auth.uid(),organization_id,'erp.warehouse')
);
CREATE POLICY procurement_needs_write ON public.procurement_material_needs FOR ALL TO authenticated
 USING(public.user_can_edit_requests(auth.uid(),organization_id) AND public.user_has_permission(auth.uid(),organization_id,'crm.requests') AND public.user_has_permission(auth.uid(),organization_id,'erp.warehouse'))
 WITH CHECK(public.user_can_edit_requests(auth.uid(),organization_id) AND public.user_has_permission(auth.uid(),organization_id,'crm.requests') AND public.user_has_permission(auth.uid(),organization_id,'erp.warehouse')
  AND EXISTS(SELECT 1 FROM public.request_objects o WHERE o.id=object_id AND o.organization_id=procurement_material_needs.organization_id)
  AND EXISTS(SELECT 1 FROM public.warehouse_products p WHERE p.id=product_id AND p.organization_id=procurement_material_needs.organization_id));

-- Prevent duplicate open follow-up tasks even under concurrent submissions.
CREATE UNIQUE INDEX planner_procurement_open_rule ON public.planner_tasks(organization_id,source_rule)
 WHERE source_rule LIKE 'procurement-followup:%' AND archived_at IS NULL AND status<>'done';

ALTER TABLE public.procurement_mail_messages ADD COLUMN response_linked_at timestamptz;
-- Aggregate the existing movement ledger; RLS remains in force.
CREATE FUNCTION public.procurement_planned_stock(p_org uuid)
RETURNS TABLE(product_id uuid,warehouse_id uuid,object_id uuid,warehouse_name text,available numeric)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT m.product_id,w.id,w.object_id,w.name,
 greatest(0,sum(CASE WHEN m.type IN ('IN','MOVE_IN','INVENTORY') THEN m.quantity
 WHEN m.type IN ('OUT','MOVE_OUT','RESERVE') THEN -m.quantity
 WHEN m.type='UNRESERVE' THEN m.quantity ELSE 0 END))::numeric
 FROM public.stock_movements m JOIN public.warehouses w ON w.id=m.warehouse_id AND w.organization_id=p_org
 WHERE m.organization_id=p_org AND w.archived_at IS NULL
 AND public.user_has_org_access(auth.uid(),p_org)
 AND public.user_has_permission(auth.uid(),p_org,'erp.warehouse')
 AND public.user_has_permission(auth.uid(),p_org,'crm.requests')
 AND m.product_id IN (SELECT n.product_id FROM public.procurement_material_needs n WHERE n.organization_id=p_org)
 GROUP BY m.product_id,w.id,w.object_id,w.name
$$;
REVOKE ALL ON FUNCTION public.procurement_planned_stock(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.procurement_planned_stock(uuid) TO authenticated;

-- Only configure an unambiguous existing group for the named organization.
DO $$
DECLARE o record; target uuid; matches integer;
BEGIN
 FOR o IN SELECT id FROM public.organizations WHERE lower(btrim(name)) IN ('ооо «сахаресурс»','ооо "сахаресурс"','ооо сахаресурс','сахаресурс') LOOP
  SELECT count(*), (array_agg(id ORDER BY id))[1] INTO matches,target FROM public.max_groups
  WHERE organization_id=o.id AND is_active AND btrim(group_name)='СахаРесурс | CRSS Оповещения';
  IF matches=1 THEN
   INSERT INTO public.ai_report_delivery_settings(organization_id,report_type,enabled,max_group_id)
   VALUES(o.id,'executive',true,target)
   ON CONFLICT(organization_id,report_type) DO UPDATE SET enabled=true,max_group_id=excluded.max_group_id,updated_at=now();
   UPDATE public.ai_report_delivery_settings SET enabled=false,updated_at=now()
   WHERE organization_id=o.id AND report_type='logistics';
  END IF;
 END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.build_executive_max_digest(p_org uuid,p_day date) RETURNS text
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
  WHERE r.status='Новая заявка' OR lower(coalesce(r.priority,'')) LIKE '%авар%'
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
  SELECT 8,'Ожидаемые КП и счета',coalesce(o.name,'Без объекта'),
   CASE m.kind WHEN 'quote' THEN 'Ожидается КП' ELSE 'Ожидается счёт' END
   ||' · '||left(r.description,85)||' · https://crssnab.com/requests?request='||r.id
  FROM public.procurement_mail_messages m JOIN active r ON r.id=ANY(m.request_ids) AND r.organization_id=m.organization_id
  LEFT JOIN public.request_objects o ON o.id=r.object_id AND o.organization_id=p_org
  WHERE m.organization_id=p_org AND m.state='sent' AND m.response_linked_at IS NULL
   AND m.sent_at >= ((p_day-14)::timestamp AT TIME ZONE 'Asia/Yakutsk')
   AND m.sent_at < ((p_day-1)::timestamp AT TIME ZONE 'Asia/Yakutsk')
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
