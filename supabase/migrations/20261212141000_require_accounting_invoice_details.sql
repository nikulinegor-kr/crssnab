CREATE OR REPLACE FUNCTION public.require_accounting_invoice_details()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF replace(lower(btrim(NEW.status)), 'ё', 'е') IS DISTINCT FROM 'счет в бухгалтерии' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF replace(lower(btrim(OLD.status)), 'ё', 'е') = 'счет в бухгалтерии' THEN
      RETURN NEW;
    END IF;
  END IF;

  IF nullif(btrim(NEW.contractor), '') IS NULL
     OR nullif(btrim(NEW.invoice_number), '') IS NULL
     OR NEW.amount IS NULL OR NEW.amount <= 0 THEN
    RAISE EXCEPTION 'Для статуса «Счёт в бухгалтерии» укажите поставщика, номер счёта и сумму больше нуля'
      USING ERRCODE = '23514', CONSTRAINT = 'request_accounting_invoice_details';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER require_accounting_invoice_details
BEFORE INSERT OR UPDATE OF status ON public.requests
FOR EACH ROW EXECUTE FUNCTION public.require_accounting_invoice_details();
