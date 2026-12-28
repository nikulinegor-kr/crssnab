import { describe, test, expect, beforeAll } from "bun:test";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const socket = process.env.LOCAL_CRSS_INTELLIGENCE_TEST_SOCKET;
const args = ["-h", socket ?? "", "-p", process.env.LOCAL_CRSS_INTELLIGENCE_TEST_PORT ?? "55451",
  "-U", "lovable", "-d", "postgres", "-X", "-qAt", "-v", "ON_ERROR_STOP=1"];
function sql(query: string) {
  if (!socket?.startsWith("/tmp/")) throw new Error("Disposable local PostgreSQL required");
  return execFileSync("psql", args, { input: query, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
}
function migration(path: string) { return readFileSync(`supabase/migrations/${path}`, "utf8"); }
function extract(source: string, pattern: RegExp) {
  const match = source.match(pattern);
  if (!match) throw new Error("Migration definition missing");
  return match[0];
}
const org = "10000000-0000-4000-8000-000000000001";
const other = "10000000-0000-4000-8000-000000000002";
const object = "20000000-0000-4000-8000-000000000001";
const statement = "30000000-0000-4000-8000-000000000001";
const uid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const as = (n: number, query: string) => sql(`SET ROLE authenticated; SET request.jwt.claim.sub = '${uid(n)}'; ${query}`);

describe.skipIf(!socket)("material AI access on isolated PostgreSQL", () => {
  beforeAll(() => {
    const auth = migration("20260906073539_c7f54f2f-c13d-465c-bfc0-f5f4c360e808.sql");
    const statements = migration("20260315123646_48c1cd04-6148-4597-a0f5-887034d48d3d.sql");
    const objects = migration("20260315124217_af79aa79-bdbc-44e4-a2e7-58b44f88153e.sql");
    const functions = ["user_has_org_access", "user_is_org_admin", "user_has_permission"].map(name =>
      extract(auth, new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\([\\s\\S]*?\\$function\\$;`))).join("\n");
    sql(`
      CREATE ROLE authenticated;
      CREATE SCHEMA auth;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      CREATE TABLE user_organizations(user_id uuid, organization_id uuid, is_active boolean, role text);
      CREATE TABLE user_permissions(user_id uuid, organization_id uuid, permission_key text, allowed boolean);
      CREATE TABLE material_statements(id uuid, organization_id uuid, object_id uuid);
      CREATE TABLE material_objects(id uuid, organization_id uuid);
      CREATE TABLE material_statement_items(id uuid, statement_id uuid, procurement_request_id uuid);
      ${functions}
      ALTER TABLE material_statements ENABLE ROW LEVEL SECURITY;
      ALTER TABLE material_objects ENABLE ROW LEVEL SECURITY;
      ${extract(statements, /CREATE POLICY "Users can view org statements"[\s\S]*?;/)}
      ${extract(objects, /CREATE POLICY "Users can view org material objects"[\s\S]*?;/)}
      GRANT USAGE ON SCHEMA public, auth TO authenticated;
      GRANT SELECT ON material_statements, material_objects, user_permissions TO authenticated;
      INSERT INTO user_organizations VALUES
        ('${uid(1)}','${org}',true,'admin'), ('${uid(2)}','${org}',true,'editor'),
        ('${uid(3)}','${org}',false,'editor'), ('${uid(4)}','${other}',true,'editor'),
        ('${uid(5)}','${org}',true,'editor');
      INSERT INTO user_permissions VALUES
        ('${uid(2)}','${org}','project.material_statements',true),
        ('${uid(5)}','${org}','project.material_statements',true),
        ('${uid(5)}','${org}','project',false);
      INSERT INTO material_objects VALUES ('${object}','${org}');
      INSERT INTO material_statements VALUES ('${statement}','${org}','${object}');
      INSERT INTO material_statement_items VALUES ('40000000-0000-4000-8000-000000000001','${statement}','50000000-0000-4000-8000-000000000001');
    `);
  });
  test("active members and admins see their own organization", () => {
    for (const n of [1, 2]) expect(as(n, `SELECT count(*) FROM material_statements WHERE id='${statement}';`)).toBe("1");
  });
  test("inactive and other organization cannot see statements", () => {
    for (const n of [3, 4]) expect(as(n, "SELECT count(*) FROM material_statements;")).toBe("0");
  });
  test("domain and parent permission values reflect actual SQL functions", () => {
    expect(as(2, `SELECT user_has_permission(auth.uid(),'${org}','project.material_statements');`)).toBe("t");
    expect(as(3, `SELECT user_has_permission(auth.uid(),'${org}','project.material_statements');`)).toBe("f");
    expect(as(5, "SELECT allowed FROM user_permissions WHERE permission_key='project';")).toBe("f");
  });
  test("purchased fixture remains linked during read operations", () => {
    as(2, "SELECT * FROM material_statements;");
    expect(sql("SELECT procurement_request_id FROM material_statement_items;")).toBe("50000000-0000-4000-8000-000000000001");
  });
});
