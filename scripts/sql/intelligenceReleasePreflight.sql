-- Aggregate-only schema and file metadata inventory. Reports no file paths or customer rows.
BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout = '15s';

SELECT name, to_regclass(name) IS NOT NULL AS present
FROM (VALUES
  ('public.departments'), ('public.warehouse_receipt_batches'), ('public.planner_tasks'),
  ('public.ai_intelligence_profiles'), ('public.ai_invoice_validation_cache'),
  ('drizzle.__drizzle_migrations'), ('supabase_migrations.schema_migrations')
) AS expected(name);

SELECT table_name, column_name
FROM information_schema.columns
WHERE table_schema = 'public'
  AND ((table_name = 'planner_tasks' AND column_name IN ('co_assignee_ids','department_id','reviewer_id'))
    OR (table_name = 'ai_conversations' AND column_name IN ('request_id','request_scoped')))
ORDER BY table_name, column_name;

SELECT b.id AS bucket, b.public, count(o.id) AS object_metadata_count
FROM storage.buckets b LEFT JOIN storage.objects o ON o.bucket_id = b.id
WHERE b.id IN ('material-statements','request-documents','request-photos','object-documents')
GROUP BY b.id, b.public ORDER BY b.id;

-- Conservative path-shape check, origin and decoded characters still need application validation.
WITH statement_paths AS (
  SELECT organization_id, object_id,
    (regexp_match(file_url,
      '^https?://[^/?#]+/storage/v1/object/(?:public|sign|authenticated)/material-statements/([^?#]+)'))[1] AS path,
    file_url ~* '(?:%2f|%5c|%00|%2e)' AS unusual_escape
  FROM public.material_statements
)
SELECT count(*) AS statements,
  count(*) FILTER (WHERE object_id IS NULL) AS without_project,
  count(*) FILTER (WHERE path IS NULL OR path ~ '(^|/)\.{1,2}(/|$)|//'
    OR unusual_escape OR split_part(path,'/',4) = ''
    OR split_part(path,'/',1) IS DISTINCT FROM organization_id::text
    OR split_part(path,'/',3) IS DISTINCT FROM object_id::text) AS requires_path_review
FROM statement_paths;

ROLLBACK;
