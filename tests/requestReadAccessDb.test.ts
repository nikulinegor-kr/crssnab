import { beforeAll, describe, expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// Never connect to Cloud: this suite accepts only a dedicated local socket/database.
const socket = process.env.LOCAL_REQUEST_READ_TEST_SOCKET;
const migration = process.env.LOCAL_REQUEST_READ_SQL ?? 'drizzle/migrations/0055_restrict_editor_request_reads.sql';
const suite = socket ? describe : describe.skip;
function sql(query: string) {
  if (socket !== '/tmp/purchase-guard-db/socket') throw Error('Disposable local database required');
  return execFileSync('psql', ['-h', socket, '-p', '55449', '-U', 'lovable', '-d',
    'request_read_test', '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1'],
    { input: query, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
}
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const ORG = id(100), OTHER = id(200);
const last = (out: string) => out.split('\n').pop() ?? '';
const seen = (user: number) => last(sql(`BEGIN; SET LOCAL ROLE authenticated;
  SELECT set_config('test.uid','${id(user)}',true);
  SELECT coalesce(string_agg(description, ',' ORDER BY description),'-') FROM public.requests; COMMIT;`));

suite('Org-wide request reads on disposable PostgreSQL', () => {
  beforeAll(() => {
    const member = (u: number, role: string, active = true, org = ORG) => `('${id(u)}','${org}','${role}',${active})`;
    const perm = (u: number, key: string, allowed: boolean) => `('${id(u)}','${ORG}','${key}',${allowed})`;
    sql(`DO $$ BEGIN
      IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
      IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
      IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
      END $$; CREATE SCHEMA auth;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS
        $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
      GRANT USAGE ON SCHEMA auth TO authenticated,anon;
      CREATE TABLE user_organizations(user_id uuid,organization_id uuid,role text,is_active boolean);
      INSERT INTO user_organizations VALUES ${[member(1, 'owner'), member(2, 'admin'), member(3, 'editor'),
        member(4, 'editor'), member(5, 'editor'), member(6, 'editor'), member(7, 'viewer'),
        member(8, 'editor', false), member(9, 'admin', true, OTHER), member(10, 'editor')].join(',')};
      CREATE TABLE user_permissions(user_id uuid,organization_id uuid,permission_key text,allowed boolean);
      INSERT INTO user_permissions VALUES ${[perm(3, 'crm', true), perm(3, 'crm.requests', true),
        perm(4, 'erp.warehouse', true), perm(4, 'crm.requests', false), perm(4, 'analytics.reports', false),
        perm(5, 'analytics.reports', true), perm(6, 'crm', false), perm(6, 'crm.requests', true),
        perm(7, 'crm.requests', true), perm(8, 'crm.requests', true)].join(',')};
      CREATE FUNCTION user_has_org_access(u uuid,o uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS
        $$ SELECT u IS NOT NULL AND EXISTS(SELECT 1 FROM user_organizations WHERE user_id=u AND organization_id=o AND is_active) $$;
      CREATE FUNCTION user_can_view_request(_user_id uuid,_org_id uuid,_applicant_user_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
      CREATE TABLE clients(id uuid PRIMARY KEY,user_id uuid);
      CREATE TABLE requests(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),organization_id uuid,description text,amount numeric,
        applicant_user_id uuid,created_by uuid,client_id uuid);
      INSERT INTO requests(organization_id,description,amount,applicant_user_id,created_by) VALUES
        ('${ORG}','a-common',100,NULL,'${id(1)}'),('${ORG}','b-applicant4',200,'${id(4)}','${id(1)}'),
        ('${ORG}','c-author10',300,NULL,'${id(10)}'),('${ORG}','d-applicant7',400,'${id(7)}','${id(1)}'),
        ('${ORG}','e-applicant8',450,'${id(8)}','${id(1)}'),('${OTHER}','z-foreign',500,NULL,'${id(9)}');
      GRANT SELECT ON ALL TABLES IN SCHEMA public TO authenticated;
      ALTER TABLE requests ENABLE ROW LEVEL SECURITY;
      CREATE POLICY "Users can view org requests" ON requests FOR SELECT USING (true);`);
    sql(readFileSync(migration, 'utf8'));
  });
  const ALL = 'a-common,b-applicant4,c-author10,d-applicant7,e-applicant8';
  test('owner and admin read the whole organization registry', () => {
    expect(seen(1)).toBe(ALL);
    expect(seen(2)).toBe(ALL);
  });
  test('editor with the requests or reports section reads the whole registry', () => {
    expect(seen(3)).toBe(ALL);
    expect(seen(5)).toBe(ALL);
  });
  test('editor without those sections reads only own requests', () => {
    expect(seen(4)).toBe('b-applicant4');
    expect(seen(10)).toBe('c-author10');
  });
  test('a switched-off parent section cancels the child grant', () => {
    expect(seen(6)).toBe('-');
  });
  test('viewer keeps only own requests even with a section grant', () => {
    expect(seen(7)).toBe('d-applicant7');
  });
  test('inactive member, other organization and anonymous read nothing here', () => {
    expect(seen(8)).toBe('-');
    expect(seen(9)).toBe('z-foreign');
    expect(sql(`BEGIN; SET LOCAL ROLE authenticated; SELECT count(*) FROM public.requests; COMMIT;`)).toBe('0');
    expect(() => sql(`BEGIN; SET LOCAL ROLE anon; SELECT public.user_can_read_org_requests('${id(1)}','${ORG}'); COMMIT;`)).toThrow(/permission denied/);
  });
  test('request actions follow the same visibility rule', () => {
    const can = (u: number, applicant = 'NULL') => sql(`SELECT public.user_can_view_request('${id(u)}','${ORG}',${applicant});`);
    expect(can(3)).toBe('t');
    expect(can(4)).toBe('f');
    expect(can(4, `'${id(4)}'`)).toBe('t');
  });
});
