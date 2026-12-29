CREATE OR REPLACE FUNCTION public.create_material_purchase(p_organization uuid, p_object uuid, p_request_object uuid, p_items uuid[], p_title text, p_applicant text, p_executor text, p_priority text, p_reason text, p_date date)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $function$
DECLARE
  v_request uuid := gen_random_uuid();
  v_count integer;
BEGIN
  -- Explicitly reproduce the organization and request INSERT policies before
  -- using the narrow privileged transaction required by the purchase-link guard.
  IF auth.uid() IS NULL
     OR NOT coalesce(public.user_has_org_access(auth.uid(), p_organization), false)
     OR NOT coalesce(public.user_can_create_requests(auth.uid(), p_organization), false) THEN
    RAISE EXCEPTION 'Нет доступа к созданию закупки' USING ERRCODE = '42501';
  END IF;
  IF coalesce(cardinality(p_items), 0) = 0
     OR nullif(btrim(p_title), '') IS NULL OR nullif(btrim(p_applicant), '') IS NULL
     OR nullif(btrim(p_executor), '') IS NULL OR nullif(btrim(p_priority), '') IS NULL
     OR nullif(btrim(p_reason), '') IS NULL THEN
    RAISE EXCEPTION 'Заполните данные заявки и выберите материалы';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.request_objects
    WHERE id = p_request_object AND organization_id = p_organization
  ) THEN
    RAISE EXCEPTION 'Выберите объект заявки';
  END IF;
  PERFORM i.id FROM public.material_statement_items i
  JOIN public.material_statements s ON s.id = i.statement_id
  WHERE i.id = ANY(p_items) AND i.organization_id = p_organization
    AND s.organization_id = p_organization AND s.object_id = p_object
    AND coalesce(i.item_type, 'material') = 'material'
    AND i.procurement_request_id IS NULL AND i.quantity > 0
  ORDER BY i.id FOR UPDATE OF i;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> cardinality(p_items) THEN
    RAISE EXCEPTION 'Часть позиций уже связана с заявкой или количество не указано';
  END IF;
  INSERT INTO public.requests (
    id, organization_id, created_by, request_number, description, status, priority,
    applicant, executor, object_id, applicant_justification, request_date, request_type
  ) VALUES (
    v_request, p_organization, auth.uid(), 'MAT-' || v_request::text, btrim(p_title),
    'Новая заявка', p_priority, btrim(p_applicant), btrim(p_executor),
    p_request_object, btrim(p_reason), p_date, 'Закупка материалов'
  );
  INSERT INTO public.request_items (request_id, organization_id, name, article, unit, quantity)
  SELECT v_request, p_organization, concat_ws(' · ', name, nullif(standard, '')),
         nullif(type_mark, ''), coalesce(nullif(unit, ''), 'шт'), quantity
  FROM public.material_statement_items
  WHERE id = ANY(p_items) AND organization_id = p_organization;
  UPDATE public.material_statement_items
  SET procurement_request_id = v_request, procurement_status = 'in_procurement'
  WHERE id = ANY(p_items) AND organization_id = p_organization;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> cardinality(p_items) THEN
    RAISE EXCEPTION 'Не удалось привязать все позиции';
  END IF;
  RETURN v_request;
END;
$function$;
REVOKE ALL ON FUNCTION public.create_material_purchase(uuid,uuid,uuid,uuid[],text,text,text,text,text,date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_material_purchase(uuid,uuid,uuid,uuid[],text,text,text,text,text,date) TO authenticated;