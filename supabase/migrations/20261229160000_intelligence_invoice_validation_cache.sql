-- Technical cache only. Access is through the authenticated, scoped Edge handler.
CREATE TABLE public.ai_invoice_validation_cache (
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  request_id uuid NOT NULL REFERENCES public.requests(id) ON DELETE CASCADE,
  source_hash text NOT NULL CHECK (source_hash ~ '^[0-9a-f]{64}$'),
  extraction_version text NOT NULL,
  extracted jsonb NOT NULL CHECK (jsonb_typeof(extracted) = 'object'),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, request_id, source_hash, extraction_version)
);
ALTER TABLE public.ai_invoice_validation_cache ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_invoice_validation_cache FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.ai_invoice_validation_cache TO service_role;
