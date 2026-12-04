BEGIN;
ALTER TABLE public.material_statement_items
  ADD COLUMN IF NOT EXISTS standard text,
  ADD COLUMN IF NOT EXISTS notes text,
  ADD COLUMN IF NOT EXISTS item_type text NOT NULL DEFAULT 'material';

CREATE OR REPLACE FUNCTION public.create_material_purchase(
  p_organization uuid, p_object uuid, p_request_object uuid, p_items uuid[],
  p_title text, p_applicant text, p_executor text, p_priority text,
  p_reason text, p_date date
) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  v_request uuid := gen_random_uuid();
  v_count integer;
BEGIN
  IF auth.uid() IS NULL OR coalesce(cardinality(p_items), 0) = 0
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

  IF pg_typeof((NULL::public.request_items).quantity) = 'integer'::regtype
     AND EXISTS (SELECT 1 FROM public.material_statement_items WHERE id = ANY(p_items) AND quantity <> trunc(quantity)) THEN
    RAISE EXCEPTION 'Для дробных количеств нужно обновить тип количества в позициях заявок';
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
  FROM public.material_statement_items WHERE id = ANY(p_items);

  UPDATE public.material_statement_items
  SET procurement_request_id = v_request, procurement_status = 'in_procurement'
  WHERE id = ANY(p_items) AND organization_id = p_organization;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> cardinality(p_items) THEN
    RAISE EXCEPTION 'Не удалось привязать все позиции';
  END IF;

  RETURN v_request;
END;
$$;
REVOKE ALL ON FUNCTION public.create_material_purchase(uuid, uuid, uuid, uuid[], text, text, text, text, text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_material_purchase(uuid, uuid, uuid, uuid[], text, text, text, text, text, date) TO authenticated;
CREATE OR REPLACE FUNCTION public.save_material_statement_rows(
  p_statement uuid, p_organization uuid, p_rows jsonb
) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR coalesce(jsonb_array_length(p_rows), 0) = 0 THEN
    RAISE EXCEPTION 'Позиции не распознаны';
  END IF;
  PERFORM id FROM public.material_statements
  WHERE id = p_statement AND organization_id = p_organization FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Ведомость недоступна'; END IF;
  IF EXISTS (SELECT 1 FROM public.material_statement_items WHERE statement_id = p_statement) THEN
    RAISE EXCEPTION 'Позиции уже сохранены';
  END IF;

  INSERT INTO public.material_statement_items
    (statement_id, organization_id, row_number, name, standard, type_mark, notes, unit, quantity, item_type)
  SELECT p_statement, p_organization, row_number, name, standard, type_mark, notes, unit, quantity, item_type
  FROM jsonb_to_recordset(p_rows) AS r(
    row_number integer, name text, standard text, type_mark text, notes text, unit text, quantity numeric, item_type text
  );
  UPDATE public.material_statements SET is_recognized = true
  WHERE id = p_statement AND organization_id = p_organization;
  IF NOT FOUND THEN RAISE EXCEPTION 'Не удалось сохранить ведомость'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.save_material_statement_rows(uuid, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_material_statement_rows(uuid, uuid, jsonb) TO authenticated;
COMMIT;
