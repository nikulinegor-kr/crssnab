\set ON_ERROR_STOP on
\if :{?disposable}
\else
\echo 'Run only in an empty disposable PostgreSQL database with -v disposable=1'
\quit
\endif
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
GRANT USAGE ON SCHEMA auth TO authenticated;
CREATE TABLE organizations(id uuid PRIMARY KEY);
INSERT INTO organizations VALUES ('10000000-0000-4000-8000-000000000001');
CREATE TABLE user_permissions(user_id uuid,organization_id uuid,permission_key text,allowed boolean);
CREATE TABLE ai_intelligence_access(organization_id uuid,user_id uuid,domain text,allowed boolean);
CREATE TABLE ai_intelligence_knowledge(id int,organization_id uuid);
CREATE TABLE ai_conversations(id int,organization_id uuid,request_id uuid);
CREATE FUNCTION user_has_org_access(uuid,uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT $1='20000000-0000-4000-8000-000000000001'::uuid AND $2='10000000-0000-4000-8000-000000000001'::uuid $$;
CREATE FUNCTION user_has_permission(uuid,uuid,text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT public.user_has_org_access($1,$2) $$;
GRANT SELECT ON user_permissions,ai_intelligence_knowledge,ai_conversations TO authenticated;
ALTER TABLE ai_intelligence_knowledge ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_conversations ENABLE ROW LEVEL SECURITY;
CREATE POLICY base_knowledge ON ai_intelligence_knowledge FOR SELECT TO authenticated USING (true);
CREATE POLICY base_conversation ON ai_conversations FOR SELECT TO authenticated USING (true);
\ir ../../supabase/migrations/20261229110000_intelligence_access.sql
\ir ../../supabase/migrations/20261229170000_intelligence_read_scope.sql
\ir ../../supabase/migrations/20261229180000_intelligence_features.sql
INSERT INTO ai_intelligence_knowledge VALUES (1,'10000000-0000-4000-8000-000000000001'),(2,'10000000-0000-4000-8000-000000000002');
INSERT INTO ai_conversations VALUES (1,'10000000-0000-4000-8000-000000000001',null),(2,'10000000-0000-4000-8000-000000000002',null);
SET ROLE authenticated;
SET test.uid='20000000-0000-4000-8000-000000000001';
DO $$ BEGIN
 IF (SELECT count(*) FROM ai_intelligence_knowledge)<>1 OR (SELECT count(*) FROM ai_conversations)<>1
 THEN RAISE EXCEPTION 'organization isolation failed'; END IF;
END $$;
RESET ROLE;
INSERT INTO ai_intelligence_features(organization_id,domain,enabled,updated_by) VALUES
 ('10000000-0000-4000-8000-000000000001','knowledge',false,'20000000-0000-4000-8000-000000000001');
SET ROLE authenticated;
DO $$ BEGIN
 IF (SELECT count(*) FROM ai_intelligence_knowledge)<>0 THEN RAISE EXCEPTION 'feature disable failed'; END IF;
END $$;
RESET ROLE;
DELETE FROM ai_intelligence_features;
INSERT INTO ai_intelligence_access VALUES ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','knowledge',false);
SET ROLE authenticated;
DO $$ BEGIN
 IF (SELECT count(*) FROM ai_intelligence_knowledge)<>0 THEN RAISE EXCEPTION 'domain deny failed'; END IF;
END $$;
RESET ROLE;
INSERT INTO user_permissions VALUES ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','ai',false);
SET ROLE authenticated;
DO $$ BEGIN
 IF (SELECT count(*) FROM ai_conversations)<>0 THEN RAISE EXCEPTION 'parent deny failed'; END IF;
END $$;
