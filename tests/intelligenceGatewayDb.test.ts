import { describe, test, expect, beforeAll } from "bun:test";
import { execFileSync, spawn } from "node:child_process";
import { readFileSync } from "node:fs";

const socket = process.env.LOCAL_CRSS_INTELLIGENCE_TEST_SOCKET;
const args = ["-h", socket ?? "", "-p", process.env.LOCAL_CRSS_INTELLIGENCE_TEST_PORT ?? "55451",
  "-U", "lovable", "-d", "postgres", "-X", "-qAt", "-v", "ON_ERROR_STOP=1"];
function sql(query: string) {
  if (!socket?.startsWith("/tmp/")) throw new Error("Disposable local PostgreSQL required");
  return execFileSync("psql", args, { input: query, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
}
function concurrent(query: string): Promise<{ code: number | null; output: string }> {
  if (!socket?.startsWith("/tmp/")) throw new Error("Disposable local PostgreSQL required");
  return new Promise(resolve => {
    const p = spawn("psql", args); let output = "";
    p.stdout.on("data", d => output += d); p.stderr.on("data", d => output += d);
    p.on("close", code => resolve({ code, output: output.trim() })); p.stdin.end(query);
  });
}
const org = "10000000-0000-4000-8000-000000000001";
const user = "20000000-0000-4000-8000-000000000001";
describe.skipIf(!socket)("AI gateway on disposable PostgreSQL", () => {
  beforeAll(() => {
    const auth = readFileSync("supabase/migrations/20260906073539_c7f54f2f-c13d-465c-bfc0-f5f4c360e808.sql", "utf8");
    const fn = auth.match(/CREATE OR REPLACE FUNCTION public\.user_has_org_access\([\s\S]*?\$function\$;/)?.[0];
    if (!fn) throw new Error("Missing membership function");
    sql(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
      CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT null::uuid $$;
      CREATE TABLE organizations(id uuid PRIMARY KEY);
      CREATE TABLE user_organizations(user_id uuid, organization_id uuid, is_active boolean);
      CREATE TABLE user_permissions(user_id uuid, organization_id uuid, permission_key text, allowed boolean);
      CREATE FUNCTION public.user_is_org_admin(uuid,uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
      ${fn}
      INSERT INTO organizations VALUES ('${org}');
      INSERT INTO user_organizations VALUES ('${user}','${org}',true);
    `);
    sql(readFileSync("supabase/migrations/20261229090000_crss_intelligence_gateway.sql", "utf8"));
    sql(`INSERT INTO ai_intelligence_limits VALUES ('${org}',3000,3000,now());
      INSERT INTO ai_intelligence_profiles VALUES ('${org}','work','anthropic','approved',1000000,1000000,2048);`);
  });
  test("authenticated cannot reserve or modify the ledger", () => {
    expect(() => sql(`SET ROLE authenticated; SELECT * FROM reserve_intelligence_usage('${org}','${user}','work',1000,1000);`)).toThrow();
    expect(() => sql("SET ROLE authenticated; DELETE FROM ai_intelligence_usage;")).toThrow();
  });
  test("concurrent reservations respect the budget and settle using rate snapshots", async () => {
    const reserve = `SET ROLE service_role; SELECT reservation_id FROM reserve_intelligence_usage('${org}','${user}','work',1000,1000);`;
    const results = await Promise.all([concurrent(reserve), concurrent(reserve)]);
    expect(results.filter(r => r.code === 0)).toHaveLength(1);
    expect(results.find(r => r.code !== 0)?.output).toContain("budget exceeded");
    const id = results.find(r => r.code === 0)!.output;
    sql("UPDATE ai_intelligence_profiles SET input_micro_usd_per_million=2000000;");
    sql(`SET ROLE service_role; SELECT settle_intelligence_usage('${id}',10,10,false);`);
    expect(sql(`SELECT charged_micro_usd FROM ai_intelligence_usage WHERE id='${id}';`)).toBe("20");
    expect(sql(`SELECT status FROM ai_intelligence_usage WHERE id='${id}';`)).toBe("completed");
  });
  test("domain restrictions cannot be edited by authenticated users", () => {
    expect(sql(`SET ROLE service_role; SELECT intelligence_domain_allowed('${org}','${user}','finance');`)).toBe("t");
    sql(`INSERT INTO ai_intelligence_access(organization_id,user_id,domain,allowed) VALUES ('${org}','${user}','finance',false);`);
    expect(sql(`SET ROLE service_role; SELECT intelligence_domain_allowed('${org}','${user}','finance');`)).toBe("f");
    expect(() => sql("SET ROLE authenticated; UPDATE ai_intelligence_access SET allowed=true;")).toThrow();
  });
  test("inactive members cannot reserve", () => {
    sql("UPDATE user_organizations SET is_active=false;");
    expect(() => sql(`SET ROLE service_role; SELECT * FROM reserve_intelligence_usage('${org}','${user}','work',1,1);`)).toThrow();
  });
});
