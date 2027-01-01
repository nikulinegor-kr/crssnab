import { beforeAll, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

// Never uses Cloud credentials: run against a disposable local PostgreSQL socket only.
const socket = process.env.LOCAL_DELETE_TEST_SOCKET;
function sql(query: string) {
  if (!socket?.startsWith("/tmp/")) throw new Error("Disposable database required");
  return execFileSync("psql", ["-h", socket, "-p", "55458", "-U", "nobody", "-d", "postgres", "-X", "-qAt", "-v", "ON_ERROR_STOP=1"], { input: query, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
}
const allowed = "00000000-0000-0000-0000-000000000001";
const other = "00000000-0000-0000-0000-000000000002";
const actor = "00000000-0000-0000-0000-000000000003";
const req = "00000000-0000-0000-0000-000000000004";
const keep = "00000000-0000-0000-0000-000000000005";
const childTables = ["ai_action_proposals", "ai_procurement_jobs", "crm_cost_entries"];
const seed = `INSERT INTO requests VALUES('${req}','${allowed}'),('${keep}','${allowed}');` + childTables.map(t => `INSERT INTO ${t}(request_id) VALUES('${req}'),('${keep}');`).join("");
const auth = `SELECT set_config('test.uid','${actor}',true); SET LOCAL ROLE authenticated;`;
const call = `SELECT hard_delete_requests(ARRAY['${req}'::uuid]);`;
const counts = `SELECT (SELECT count(*) FROM requests)::text || '/' || ${childTables.map(t => `(SELECT count(*) FROM ${t})::text`).join(" || '/' || ")};`;

(socket ? describe : describe.skip)("Permanent request deletion on isolated PostgreSQL", () => {
  beforeAll(() => {
    sql(`CREATE ROLE authenticated; CREATE ROLE anon; CREATE SCHEMA auth;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
      GRANT USAGE ON SCHEMA auth TO authenticated;
      CREATE FUNCTION user_can_edit_requests(uuid,uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT $1='${actor}'::uuid AND $2='${allowed}'::uuid $$;
      CREATE TABLE requests(id uuid PRIMARY KEY, organization_id uuid);
      ${childTables.map(t => `CREATE TABLE ${t}(id uuid DEFAULT gen_random_uuid(), request_id uuid NOT NULL REFERENCES requests(id) ON DELETE ${t === "crm_cost_entries" ? "RESTRICT" : "NO ACTION"});`).join("\n")}
      ${["request_items", "warehouse_units", "warehouse_documents", "warehouse_document_lines", "warehouse_issues", "warehouse_receipt_batches", "warehouse_ledger", "warehouse_issue_usages", "warehouse_issue_returns", "warehouse_receipt_batch_lines", "warehouse_request_receipts", "warehouse_balances", "warehouse_damaged_balances", "warehouse_inventory_lines", "warehouse_inventories", "procurement_items"].map(t => `CREATE TABLE ${t}(id uuid, request_id uuid, source_request_id uuid, request_item_id uuid, unit_id uuid, document_id uuid, issue_id uuid, batch_id uuid, line_id uuid);`).join("\n")}
      GRANT SELECT ON ALL TABLES IN SCHEMA public TO authenticated;
      CREATE FUNCTION fail_delete_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF current_setting('test.fail',true)='on' THEN RAISE EXCEPTION 'test forced failure'; END IF; RETURN OLD; END $$;
      CREATE TRIGGER fail_delete BEFORE DELETE ON requests FOR EACH ROW EXECUTE FUNCTION fail_delete_test();`);
    sql(readFileSync("drizzle/migrations/0060_hard_delete_requests_ai_costs.sql", "utf8"));
  });

  test("deletes AI jobs, proposals and costs with the request, keeping unrelated records", () => {
    const out = sql(`BEGIN;${seed}${auth}${call}${counts}ROLLBACK;`).split("\n");
    expect(out.slice(-2)).toEqual(["1", "1/1/1/1"]);
  });

  test("mixed-organization deletion is denied before any cleanup", () => {
    sql(`BEGIN;${seed}UPDATE requests SET organization_id='${other}' WHERE id='${keep}';COMMIT;`);
    try {
      expect(() => sql(`BEGIN;${auth}SELECT hard_delete_requests(ARRAY['${req}'::uuid,'${keep}'::uuid]);COMMIT;`)).toThrow(/Недостаточно прав/);
      expect(sql(counts)).toBe("2/2/2/2");
    } finally { sql(childTables.map(t => `DELETE FROM ${t};`).join("") + "DELETE FROM requests;"); }
  });

  test("failure of final deletion rolls back all child cleanup", () => {
    sql(`BEGIN;${seed}COMMIT;`);
    try {
      expect(() => sql(`BEGIN;${auth}SELECT set_config('test.fail','on',true);${call}COMMIT;`)).toThrow(/test forced failure/);
      expect(sql(counts)).toBe("2/2/2/2");
    } finally { sql(childTables.map(t => `DELETE FROM ${t};`).join("") + "DELETE FROM requests;"); }
  });

  test("requires sign-in and denies anonymous execution", () => {
    expect(() => sql(`BEGIN;${call}ROLLBACK;`)).toThrow(/Требуется вход/);
    expect(sql("SELECT has_function_privilege('anon','hard_delete_requests(uuid[])','execute');")).toBe("f");
  });

  test("a repeated deletion returns zero and does not affect another request", () => {
    const out = sql(`BEGIN;${seed}${auth}${call}${call}${counts}ROLLBACK;`).split("\n");
    expect(out.slice(-3)).toEqual(["1", "0", "1/1/1/1"]);
  });
});