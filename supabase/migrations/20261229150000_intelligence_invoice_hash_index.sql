-- Speed up duplicate-file lookup without changing existing invoice records.
CREATE INDEX IF NOT EXISTS request_invoice_extracts_source_hash_idx
  ON public.request_invoice_extracts (source_hash) WHERE source_hash IS NOT NULL;
