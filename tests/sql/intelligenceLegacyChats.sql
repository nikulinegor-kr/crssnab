-- Run in a disposable pre-Intelligence schema with psql, from this file's directory.
\set ON_ERROR_STOP on
BEGIN;
DO $$ BEGIN
  IF EXISTS (SELECT FROM auth.users) OR EXISTS (SELECT FROM public.requests) THEN
    RAISE EXCEPTION 'Empty disposable database required';
  END IF;
END $$;
INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES(gen_random_uuid(),'chat@example.invalid','{}') RETURNING id AS uid \gset
INSERT INTO organizations(name) VALUES ('A') RETURNING id AS org \gset
INSERT INTO organizations(name) VALUES ('B') RETURNING id AS other \gset
INSERT INTO user_organizations(user_id,organization_id,role) VALUES (:'uid',:'org','admin');
INSERT INTO requests(organization_id,request_number,description,request_date)
VALUES (:'org','100','Fixture A',current_date) RETURNING id AS req \gset
INSERT INTO requests(organization_id,request_number,description,request_date)
VALUES (:'other','100','Fixture B',current_date),(:'org','X-2','First',current_date),(:'org','X-2','Second',current_date);
INSERT INTO ai_conversations(user_id,organization_id,title)
SELECT :'uid',:'org',t FROM unnest(ARRAY['Заявка 100','Заявка X-2','Заявка 999','Общий чат']) t;
INSERT INTO ai_messages(conversation_id,role,content)
SELECT id,'user','Fixture' FROM ai_conversations WHERE user_id=:'uid';
\ir ../../supabase/migrations/20261229090000_crss_intelligence_gateway.sql
\ir ../../supabase/migrations/20261229100000_intelligence_invoice_provenance.sql
\ir ../../supabase/migrations/20261229110000_intelligence_access.sql
\ir ../../supabase/migrations/20261229120000_intelligence_conversation_scope.sql
\ir ../../supabase/migrations/20261229130000_intelligence_task_confirmation.sql
\ir ../../supabase/migrations/20261229140000_intelligence_message_origin.sql
\ir ../../supabase/migrations/20261229150000_intelligence_invoice_hash_index.sql
\ir ../../supabase/migrations/20261229160000_intelligence_invoice_validation_cache.sql
\ir ../../supabase/migrations/20261229170000_intelligence_read_scope.sql
\ir ../../supabase/migrations/20261229180000_intelligence_features.sql
\ir ../../supabase/migrations/20261229190000_intelligence_knowledge_insert_scope.sql
\ir ../../supabase/migrations/20261229200000_private_material_storage.sql
\ir ../../supabase/migrations/20261229210000_preserve_request_chat_scope.sql
SELECT set_config('request.jwt.claim.sub',:'uid',true);
SET LOCAL ROLE authenticated;
SELECT 1 / ((count(*)=2 AND count(*) FILTER (WHERE request_id=:'req')=1)::int) FROM ai_conversations;
SELECT 1 / ((count(*)=2)::int) FROM ai_messages;
DO $$ BEGIN
  BEGIN
    UPDATE ai_conversations SET request_id=NULL,request_scoped=false WHERE request_id IS NOT NULL;
    RAISE EXCEPTION 'User detached a request chat';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;
DELETE FROM requests WHERE id=:'req' AND description='Fixture A';
SET LOCAL ROLE authenticated;
SELECT 1 / ((count(*)=1 AND min(title)='Общий чат')::int) FROM ai_conversations;
SELECT 1 / ((count(*)=1)::int) FROM ai_messages;
RESET ROLE;
SELECT 1 / ((count(*)=4)::int) FROM ai_messages;
ROLLBACK;
