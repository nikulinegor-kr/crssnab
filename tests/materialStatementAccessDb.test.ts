import { beforeAll, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

// Runs only against a disposable local PostgreSQL (socket under /tmp), never against project data.
const socket = process.env.LOCAL_MATERIAL_TEST_SOCKET;
const port = process.env.LOCAL_MATERIAL_TEST_PORT ?? "55447";
const suite = socket ? describe : describe.skip;
const A = "00000000-0000-0000-0000-0000000000a1", B = "00000000-0000-0000-0000-0000000000b2";
const OBJ_A = "00000000-0000-0000-0000-00000000a0b1", OBJ_B = "00000000-0000-0000-0000-00000000b0b1";
const ST_A = "00000000-0000-0000-0000-00000000a5a1", ST_B = "00000000-0000-0000-0000-00000000b5b1";
const REQ = "00000000-0000-0000-0000-00000000d001";
const U = {
  admin: "00000000-0000-0000-0000-000000000001", member: "00000000-0000-0000-0000-000000000002",
  noperm: "00000000-0000-0000-0000-000000000003", parentDenied: "00000000-0000-0000-0000-000000000004",
  inactive: "00000000-0000-0000-0000-000000000005", bMember: "00000000-0000-0000-0000-000000000006",
};
const PERMISSION = "project.material_statements";

function sql(query: string) {
  if (!socket?.startsWith("/tmp/")) throw Error("Disposable database required");
  return execFileSync("psql", ["-h", socket, "-p", port, "-U", "lovable", "-d", "postgres", "-X", "-q", "-v", "ON_ERROR_STOP=1", "-At"],
    { input: query, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
}
/** Runs the same reads the edge guard performs, as `authenticated`, with RLS applied. */
const as = (user: string, query: string) =>
  sql(`BEGIN; SELECT set_config('test.uid','${user}',true); SET LOCAL ROLE authenticated; ${query}; ROLLBACK;`).split("\n").pop()!;
const migration = (name: string) => readFileSync(new URL(`../supabase/migrations/${name}`, import.meta.url), "utf8");
const fn = (source: string, name: string) => {
  const match = new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\([\\s\\S]*?\\$function\\$;`).exec(source);
  if (!match) throw Error(`${name} not found in migration`);
  return match[0];
};
const snapshot = () => sql("SELECT md5(string_agg(i::text, '|' ORDER BY id)) FROM public.material_statement_items i");

suite("material statement guard on disposable PostgreSQL (two organizations)", () => {
  beforeAll(() => {
    const access = migration("20260906073539_c7f54f2f-c13d-465c-bfc0-f5f4c360e808.sql");
    const policies = [...migration("20260315123646_48c1cd04-6148-4597-a0f5-887034d48d3d.sql")
      .matchAll(/CREATE POLICY "[^"]+" ON public\.material_statement(?:s|_items)\s[\s\S]*?;/g)].map(m => m[0]);
    if (policies.length !== 8) throw Error(`expected 8 table policies, found ${policies.length}`);
    sql(`
      DROP SCHEMA IF EXISTS public CASCADE; DROP SCHEMA IF EXISTS auth CASCADE; CREATE SCHEMA public; CREATE SCHEMA auth;
      DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
      CREATE TABLE public.user_organizations(user_id uuid, organization_id uuid, role text, is_active boolean NOT NULL DEFAULT true);
      CREATE TABLE public.user_permissions(user_id uuid, organization_id uuid, permission_key text, allowed boolean);
      CREATE TABLE public.material_statements(id uuid PRIMARY KEY, organization_id uuid NOT NULL, object_id uuid NOT NULL, file_url text, file_type text);
      CREATE TABLE public.material_statement_items(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), statement_id uuid NOT NULL,
        organization_id uuid NOT NULL, name text, quantity numeric, procurement_request_id uuid);
      ${fn(access, "user_has_org_access")} ${fn(access, "user_is_org_admin")} ${fn(access, "user_has_permission")}
      ALTER TABLE public.material_statements ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.material_statement_items ENABLE ROW LEVEL SECURITY;
      ${policies.join("\n")}
      GRANT USAGE ON SCHEMA public, auth TO authenticated;
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
      GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated; GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated;
      INSERT INTO public.user_organizations VALUES
        ('${U.admin}','${A}','admin',true), ('${U.member}','${A}','member',true), ('${U.noperm}','${A}','member',true),
        ('${U.parentDenied}','${A}','member',true), ('${U.inactive}','${A}','member',false), ('${U.bMember}','${B}','member',true);
      INSERT INTO public.user_permissions VALUES
        ('${U.member}','${A}','${PERMISSION}',true), ('${U.parentDenied}','${A}','${PERMISSION}',true),
        ('${U.parentDenied}','${A}','project',false), ('${U.inactive}','${A}','${PERMISSION}',true), ('${U.bMember}','${B}','${PERMISSION}',true);
      INSERT INTO public.material_statements VALUES ('${ST_A}','${A}','${OBJ_A}','x','pdf'), ('${ST_B}','${B}','${OBJ_B}','x','pdf');
      INSERT INTO public.material_statement_items(statement_id, organization_id, name, quantity, procurement_request_id) VALUES
        ('${ST_A}','${A}','Щебень',6465.87,'${REQ}'), ('${ST_A}','${A}','Песок',0.41,NULL), ('${ST_B}','${B}','Бетон',3,NULL);
    `);
  });

  const sees = (user: string, statement: string) => as(user, `SELECT count(*) FROM public.material_statements WHERE id='${statement}'`);
  const rpc = (user: string, name: string, org: string, key?: string) =>
    as(user, `SELECT public.${name}('${user}','${org}'${key ? `,'${key}'` : ""})`);

  test("2: a member of B cannot read a statement or rows of A, and vice versa", () => {
    expect(sees(U.bMember, ST_A)).toBe("0");
    expect(sees(U.member, ST_B)).toBe("0");
    expect(as(U.bMember, `SELECT count(*) FROM public.material_statement_items WHERE statement_id='${ST_A}'`)).toBe("0");
    expect(rpc(U.bMember, "user_has_org_access", A)).toBe("f");
  });

  test("6: an inactive member reads nothing and has no access or permission", () => {
    expect(sees(U.inactive, ST_A)).toBe("0");
    expect(rpc(U.inactive, "user_has_org_access", A)).toBe("f");
    expect(rpc(U.inactive, "user_has_permission", A, PERMISSION)).toBe("f");
  });

  test("4: table policies alone admit a member without the section permission, the RPC does not", () => {
    expect(sees(U.noperm, ST_A)).toBe("1");
    expect(rpc(U.noperm, "user_has_permission", A, PERMISSION)).toBe("f");
  });

  test("5: the permission RPC ignores a parent denial, so the guard must check it explicitly", () => {
    expect(rpc(U.parentDenied, "user_has_permission", A, PERMISSION)).toBe("t");
    expect(rpc(U.parentDenied, "user_is_org_admin", A)).toBe("f");
    expect(as(U.parentDenied, `SELECT allowed FROM public.user_permissions WHERE user_id='${U.parentDenied}' AND organization_id='${A}' AND permission_key='project'`)).toBe("f");
  });

  test("14: admin and permitted member pass every check", () => {
    for (const user of [U.admin, U.member]) {
      expect(sees(user, ST_A)).toBe("1");
      expect(rpc(user, "user_has_org_access", A)).toBe("t");
      expect(rpc(user, "user_has_permission", A, PERMISSION)).toBe("t");
    }
    expect(rpc(U.admin, "user_is_org_admin", A)).toBe("t");
  });

  test("10-12: the guard's read sequence, repeated and interleaved with a purchase, never alters stored rows", () => {
    const before = snapshot();
    const reads = `SELECT count(*) FROM public.material_statements WHERE id='${ST_A}';
      SELECT public.user_has_org_access('${U.member}','${A}'); SELECT public.user_has_permission('${U.member}','${A}','${PERMISSION}');
      SELECT public.user_is_org_admin('${U.member}','${A}')`;
    as(U.member, reads);
    as(U.member, reads);
    expect(snapshot()).toBe(before);
    sql(`UPDATE public.material_statement_items SET procurement_request_id='${REQ}' WHERE name='Песок'`);
    const linked = snapshot();
    as(U.member, reads);
    as(U.admin, reads);
    expect(snapshot()).toBe(linked);
    expect(sql(`SELECT count(*) FROM public.material_statement_items WHERE statement_id='${ST_A}' AND procurement_request_id='${REQ}'`)).toBe("2");
  });
});
