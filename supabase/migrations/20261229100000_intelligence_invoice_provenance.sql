-- Preserve historical extraction rows. Unknown provenance forces a fresh extraction.
ALTER TABLE public.request_invoice_extracts
  ADD COLUMN source_hash text,
  ADD COLUMN extraction_version text,
  ADD COLUMN extraction_provider text;
ALTER TABLE public.request_invoice_extracts ADD CONSTRAINT invoice_extract_hash_format
  CHECK (source_hash IS NULL OR source_hash ~ '^[0-9a-f]{64}$');
DROP POLICY IF EXISTS invoice_extract_read ON public.request_invoice_extracts;
DROP POLICY IF EXISTS invoice_extract_insert ON public.request_invoice_extracts;
DROP POLICY IF EXISTS invoice_extract_update ON public.request_invoice_extracts;
REVOKE INSERT, UPDATE, DELETE ON public.request_invoice_extracts FROM authenticated, anon;
CREATE POLICY invoice_extract_read ON public.request_invoice_extracts FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.requests r WHERE r.id = request_id
      AND public.user_has_org_access(auth.uid(), r.organization_id)
      AND (public.user_has_permission(auth.uid(), r.organization_id, 'crm.trust_letters')
        OR public.can_approve_crss_invoices(r.organization_id))
  ));
