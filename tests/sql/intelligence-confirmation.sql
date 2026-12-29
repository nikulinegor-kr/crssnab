\set ON_ERROR_STOP on
\if :{?disposable}
\else
\echo 'Run only in a disposable empty PostgreSQL database with -v disposable=1'
\quit
\endif
-- Minimal isolated schema. Never run against an application database.
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
GRANT USAGE ON SCHEMA auth TO authenticated;
CREATE TABLE organizations(id uuid PRIMARY KEY);
CREATE TABLE requests(id uuid PRIMARY KEY,organization_id uuid,applicant_user_id uuid,updated_at timestamptz);
CREATE TABLE planner_tasks(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),organization_id uuid,request_id uuid,title text,description text,status text,priority text,assignee_id uuid,due_date timestamptz,created_by uuid,source text);
CREATE TABLE user_permissions(user_id uuid,organization_id uuid,permission_key text,allowed boolean);
CREATE TABLE ai_intelligence_access(organization_id uuid,user_id uuid,domain text,allowed boolean);
CREATE FUNCTION user_has_org_access(uuid,uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT $1='20000000-0000-4000-8000-000000000001'::uuid AND $2='10000000-0000-4000-8000-000000000001'::uuid $$;
CREATE FUNCTION user_has_permission(uuid,uuid,text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT public.user_has_org_access($1,$2) $$;
CREATE FUNCTION user_can_view_request(uuid,uuid,uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT public.user_has_org_access($1,$2) $$;
CREATE FUNCTION user_has_planner_access(uuid,uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT public.user_has_org_access($1,$2) $$;
CREATE FUNCTION user_can_manage_tasks(uuid,uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT public.user_has_org_access($1,$2) $$;

INSERT INTO organizations VALUES ('10000000-0000-4000-8000-000000000001');
INSERT INTO requests VALUES ('30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001',null,'2026-01-01');

\ir ../../supabase/migrations/20261229110000_intelligence_access.sql
\ir ../../supabase/migrations/20261229130000_intelligence_task_confirmation.sql
INSERT INTO ai_action_proposals(id,organization_id,user_id,request_id,request_updated_at,payload) VALUES
('40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','2026-01-01','{"title":"Проверить","priority":"medium"}');
SELECT canonical_hash AS proposal_hash FROM ai_action_proposals \gset
SET ROLE authenticated;
SET test.uid='20000000-0000-4000-8000-000000000001';
SELECT confirm_intelligence_task('40000000-0000-4000-8000-000000000001', :'proposal_hash');
SELECT confirm_intelligence_task('40000000-0000-4000-8000-000000000001', :'proposal_hash');
RESET ROLE;
DO $$ BEGIN IF (SELECT count(*) FROM planner_tasks)<>1 THEN RAISE EXCEPTION 'duplicate task'; END IF; END $$;
SET ROLE authenticated;
SET test.uid='20000000-0000-4000-8000-000000000002';
DO $$ BEGIN
 BEGIN PERFORM confirm_intelligence_task('40000000-0000-4000-8000-000000000001','invalid'); RAISE EXCEPTION 'foreign confirm allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
