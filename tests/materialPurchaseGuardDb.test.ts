import { beforeAll, describe, expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// Never connect to Cloud: this suite accepts only a dedicated local socket/database.
const socket = process.env.LOCAL_PURCHASE_TEST_SOCKET;
const suite = socket ? describe : describe.skip;
function sql(query: string) {
  if (socket !== '/tmp/purchase-guard-db/socket') throw Error('Disposable local database required');
  return execFileSync('psql', ['-h', socket, '-p', '55449', '-U', 'lovable', '-d',
    'purchase_guard_test', '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1'],
    { input: query, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
}
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const actor = (q: string, user = id(1)) => `BEGIN; SET LOCAL ROLE authenticated;
  SELECT set_config('test.uid','${user}',true); ${q} COMMIT;`;
const purchase = (items = [10], org = 2, object = 3, requestObject = 4) =>
  `SELECT public.create_material_purchase('${id(org)}','${id(object)}','${id(requestObject)}',
    ARRAY[${items.map(n => `'${id(n)}'::uuid`).join(',')}],
    'Материалы','Заявитель','Исполнитель','Планово','Закупка','2026-12-29');`;

suite('Guarded material purchase on disposable PostgreSQL', () => {
  beforeAll(() => {
    sql(`DO $$ BEGIN
      IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
      IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
      END $$; CREATE SCHEMA auth;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS
        $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
      GRANT USAGE ON SCHEMA auth TO authenticated,anon;
      CREATE TABLE user_organizations(user_id uuid,organization_id uuid,is_active boolean);
      INSERT INTO user_organizations VALUES('${id(1)}','${id(2)}',true),('${id(5)}','${id(6)}',true),('${id(7)}','${id(2)}',false);
      CREATE FUNCTION user_has_org_access(u uuid,o uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS
        $$ SELECT EXISTS(SELECT 1 FROM user_organizations WHERE user_id=u AND organization_id=o AND is_active) $$;
      CREATE FUNCTION user_can_create_requests(u uuid,o uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path=public AS $$ SELECT public.user_has_org_access(u,o) $$;
      CREATE TABLE request_objects(id uuid PRIMARY KEY,organization_id uuid);
      INSERT INTO request_objects VALUES('${id(4)}','${id(2)}'),('${id(8)}','${id(6)}');
      CREATE TABLE material_statements(id uuid PRIMARY KEY,organization_id uuid,object_id uuid);
      INSERT INTO material_statements VALUES('${id(9)}','${id(2)}','${id(3)}'),('${id(19)}','${id(6)}','${id(3)}');
      CREATE TABLE requests(id uuid PRIMARY KEY,organization_id uuid,created_by uuid,request_number text,description text,status text,priority text,applicant text,executor text,object_id uuid,applicant_justification text,request_date date,request_type text);
      CREATE TABLE request_items(request_id uuid,organization_id uuid,name text,article text,unit text,quantity numeric);
      CREATE TABLE material_statement_items(id uuid PRIMARY KEY,statement_id uuid,organization_id uuid,item_type text,procurement_request_id uuid,procurement_status text,quantity numeric,name text,standard text,type_mark text,unit text);
      INSERT INTO material_statement_items(id,statement_id,organization_id,quantity,name) SELECT
        ('00000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid,'${id(9)}','${id(2)}',0.41,'Знаки' FROM generate_series(10,17) n;
      INSERT INTO material_statement_items(id,statement_id,organization_id,quantity,name) VALUES('${id(20)}','${id(19)}','${id(6)}',1,'Чужие');
      GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
      ALTER TABLE material_statement_items ENABLE ROW LEVEL SECURITY;
      CREATE POLICY org_items ON material_statement_items TO authenticated USING(user_has_org_access(auth.uid(),organization_id)) WITH CHECK(user_has_org_access(auth.uid(),organization_id));`);
    const original = readFileSync('drizzle/migrations/0053_security_findings_server_only_jobs_and_data_integrity.sql', 'utf8');
    sql(original.slice(original.indexOf('CREATE OR REPLACE FUNCTION public.guard_material_item_purchase_link()'), original.indexOf('-- 10. Subscriptions')));
    sql(readFileSync('drizzle/migrations/0054_preserve_guarded_material_purchase_creation.sql', 'utf8'));
  });
  test('active member creates and links fractional purchase atomically', () => {
    sql(actor(purchase()));
    expect(sql(`SELECT quantity FROM request_items;`)).toBe('0.41');
    expect(sql(`SELECT count(*) FROM requests r JOIN material_statement_items i ON i.procurement_request_id=r.id WHERE r.created_by='${id(1)}' AND i.id='${id(10)}';`)).toBe('1');
  });
  test('direct link changes remain forbidden', () => {
    expect(() => sql(actor(`UPDATE material_statement_items SET procurement_request_id='${id(30)}' WHERE id='${id(11)}';`))).toThrow(/только при создании закупки/);
    expect(() => sql(actor(`UPDATE material_statement_items SET procurement_request_id=NULL WHERE id='${id(10)}';`))).toThrow(/только при создании закупки/);
  });
  test('manual inserts cannot forge a purchase link', () => {
    expect(() => sql(actor(`INSERT INTO material_statement_items(id,organization_id,procurement_request_id) VALUES('${id(31)}','${id(2)}','${id(30)}');`))).toThrow(/только при создании закупки/);
  });
  test('other organization and inactive member cannot create purchases', () => {
    expect(() => sql(actor(purchase([11]), id(5)))).toThrow(/Нет доступа/);
    expect(() => sql(actor(purchase([11]), id(7)))).toThrow(/Нет доступа/);
  });
  test('foreign rows and foreign request object fail before inserts', () => {
    const before = sql('SELECT count(*) FROM requests;');
    expect(() => sql(actor(purchase([11,20])))).toThrow(/Часть позиций/);
    expect(() => sql(actor(purchase([11],2,3,8)))).toThrow(/Выберите объект/);
    expect(sql('SELECT count(*) FROM requests;')).toBe(before);
  });
  test('duplicate, previously purchased and wrong-source rows are rejected', () => {
    expect(() => sql(actor(purchase([11,11])))).toThrow(/Часть позиций/);
    expect(() => sql(actor(purchase([10])))).toThrow(/Часть позиций/);
    expect(() => sql(actor(purchase([11],2,99)))).toThrow(/Часть позиций/);
  });
  test('non-material and zero quantity cannot become purchases', () => {
    sql(`UPDATE material_statement_items SET item_type='work' WHERE id='${id(12)}'; UPDATE material_statement_items SET quantity=0 WHERE id='${id(13)}';`);
    expect(() => sql(actor(purchase([12])))).toThrow(/Часть позиций/);
    expect(() => sql(actor(purchase([13])))).toThrow(/Часть позиций/);
  });
  test('anonymous caller has no execute privilege', () => {
    expect(sql(`SELECT has_function_privilege('anon','public.create_material_purchase(uuid,uuid,uuid,uuid[],text,text,text,text,text,date)','EXECUTE');`)).toBe('f');
  });
});