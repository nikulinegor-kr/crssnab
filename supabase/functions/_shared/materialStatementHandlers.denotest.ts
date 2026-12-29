// Runs the real stage 1A handlers against an in-process fake backend and a stubbed model.
// Run explicitly:  deno test -A supabase/functions/_shared/materialStatementHandlers.denotest.ts
// No project database, storage or paid model call is touched.
import { assert, assertEquals } from "jsr:@std/assert@1";

const A = "00000000-0000-0000-0000-0000000000a1", B = "00000000-0000-0000-0000-0000000000b2";
const OBJ_A = "00000000-0000-0000-0000-00000000a0b1", OBJ_A2 = "00000000-0000-0000-0000-00000000a0b2", OBJ_B = "00000000-0000-0000-0000-00000000b0b1";
const ST_A = "00000000-0000-0000-0000-00000000a5a1", ST_B = "00000000-0000-0000-0000-00000000b5b1";
const SEC_A = "00000000-0000-0000-0000-00000000a6a1", SEC_A2 = "00000000-0000-0000-0000-00000000a6a2", SEC_B = "00000000-0000-0000-0000-00000000b6b1";
const REQ = "00000000-0000-0000-0000-00000000d001";
const U = {
  admin: "00000000-0000-0000-0000-000000000001", member: "00000000-0000-0000-0000-000000000002",
  noperm: "00000000-0000-0000-0000-000000000003", parentDenied: "00000000-0000-0000-0000-000000000004",
  inactive: "00000000-0000-0000-0000-000000000005", bMember: "00000000-0000-0000-0000-000000000006",
};
const PDF = new TextEncoder().encode("%PDF-1.4 synthetic statement");
const url = (path: string, bucket = "material-statements") => `https://files.invalid/storage/v1/object/public/${bucket}/${path}`;
type Row = Record<string, unknown>;

function seed() {
  return {
    user_organizations: [
      { user_id: U.admin, organization_id: A, role: "admin", is_active: true },
      { user_id: U.member, organization_id: A, role: "member", is_active: true },
      { user_id: U.noperm, organization_id: A, role: "member", is_active: true },
      { user_id: U.parentDenied, organization_id: A, role: "member", is_active: true },
      { user_id: U.inactive, organization_id: A, role: "member", is_active: false },
      { user_id: U.bMember, organization_id: B, role: "member", is_active: true },
    ] as Row[],
    user_permissions: [
      { user_id: U.member, organization_id: A, permission_key: "project.material_statements", allowed: true },
      { user_id: U.parentDenied, organization_id: A, permission_key: "project.material_statements", allowed: true },
      { user_id: U.parentDenied, organization_id: A, permission_key: "project", allowed: false },
      { user_id: U.inactive, organization_id: A, permission_key: "project.material_statements", allowed: true },
      { user_id: U.bMember, organization_id: B, permission_key: "project.material_statements", allowed: true },
    ] as Row[],
    material_objects: [
      { id: OBJ_A, organization_id: A }, { id: OBJ_A2, organization_id: A }, { id: OBJ_B, organization_id: B },
    ] as Row[],
    material_statements: [
      { id: ST_A, organization_id: A, object_id: OBJ_A, file_type: "pdf", file_url: url(`${A}/2026/${OBJ_A}/incoming/a.pdf`), folder_id: null, section_id: null, classification_status: "pending" },
      { id: ST_B, organization_id: B, object_id: OBJ_B, file_type: "pdf", file_url: url(`${B}/2026/${OBJ_B}/incoming/b.pdf`), folder_id: null, section_id: null, classification_status: "pending" },
    ] as Row[],
    material_statement_items: [
      { id: "i1", statement_id: ST_A, organization_id: A, name: "Щебень фр. 20-40", quantity: 6465.87, procurement_request_id: REQ },
      { id: "i2", statement_id: ST_A, organization_id: A, name: "Песок", quantity: 0.41, procurement_request_id: null },
    ] as Row[],
    material_sections: [
      { id: SEC_A, name: "ОВ", object_id: OBJ_A, organization_id: A },
      { id: SEC_A2, name: "ВК", object_id: OBJ_A2, organization_id: A },
      { id: SEC_B, name: "КЖ", object_id: OBJ_B, organization_id: B },
    ] as Row[],
    material_folders: [
      { id: "f-a", section_id: SEC_A, object_id: OBJ_A, organization_id: A, type: "materials" },
    ] as Row[],
    classification_rules: [] as Row[],
    files: new Map<string, Uint8Array>([
      [`${A}/2026/${OBJ_A}/incoming/a.pdf`, PDF], [`${B}/2026/${OBJ_B}/incoming/b.pdf`, PDF],
    ]),
  };
}
let db = seed();
const log = { mutations: [] as string[], provider: 0, external: [] as string[], storage: [] as string[] };
const knobs = { rpcBroken: false, providerFails: false, duringProvider: null as null | (() => void) };
function reset() {
  db = seed(); log.mutations = []; log.provider = 0; log.external = []; log.storage = [];
  knobs.rpcBroken = false; knobs.providerFails = false; knobs.duringProvider = null;
}

const b64 = (value: unknown) => btoa(JSON.stringify(value)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
const jwt = (sub: string) => `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub, role: "authenticated", aud: "authenticated", exp: 4102444800, iat: 1 })}.sig-${sub}`;
const tokens = new Map(Object.values(U).map(id => [jwt(id), id]));
const active = (user: string, org: unknown) => db.user_organizations.some(m => m.user_id === user && m.organization_id === org && m.is_active);
const admin = (user: string, org: unknown) => db.user_organizations.some(m => m.user_id === user && m.organization_id === org && m.is_active && ["owner", "admin"].includes(m.role as string));
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

async function backend(request: Request): Promise<Response> {
  const { pathname, searchParams } = new URL(request.url);
  const user = tokens.get((request.headers.get("authorization") ?? "").replace(/^Bearer /, ""));
  if (pathname === "/auth/v1/user") return user ? json({ id: user, aud: "authenticated", role: "authenticated" }) : json({ msg: "invalid JWT" }, 401);
  if (!user) return json({ message: "JWT required" }, 401);
  const rpc = /^\/rest\/v1\/rpc\/(\w+)$/.exec(pathname);
  if (rpc && request.method === "POST") {
    if (knobs.rpcBroken) return json({ message: "permission denied for function" }, 500);
    const args = await request.json();
    if (rpc[1] === "user_has_org_access") return json(active(args._user_id, args._org_id));
    if (rpc[1] === "user_is_org_admin") return json(admin(args._user_id, args._org_id));
    if (rpc[1] === "user_has_permission") {
      return json(active(args._user_id, args._org_id) && (admin(args._user_id, args._org_id) || db.user_permissions.some(p =>
        p.user_id === args._user_id && p.organization_id === args._org_id && p.permission_key === args._permission_key && p.allowed === true)));
    }
  }
  const table = /^\/rest\/v1\/(\w+)$/.exec(pathname)?.[1] as keyof ReturnType<typeof seed> | undefined;
  if (table && request.method === "GET" && Array.isArray(db[table])) {
    let rows = (db[table] as Row[]).filter(row => table === "user_permissions" ? row.user_id === user : active(user, row.organization_id));
    for (const [key, value] of searchParams) {
      if (value.startsWith("eq.")) rows = rows.filter(row => String(row[key]) === value.slice(3));
    }
    return json(rows);
  }
  const file = /^\/storage\/v1\/object\/([^/]+)\/(.+)$/.exec(pathname);
  if (file && request.method === "GET") {
    const path = decodeURIComponent(file[2]);
    log.storage.push(`${file[1]}/${path}`);
    // Mirrors the migration policy: membership by first folder, deliberately without is_active.
    const allowed = file[1] === "material-statements" && db.user_organizations.some(m => m.user_id === user && m.organization_id === path.split("/")[0]);
    const bytes = allowed ? db.files.get(path) : undefined;
    return bytes ? new Response(new Blob([bytes.slice().buffer]), { headers: { "Content-Type": "application/pdf" } }) : json({ message: "Object not found" }, 404);
  }
  log.mutations.push(`${request.method} ${pathname}`);
  return json({ message: "write rejected by test backend" }, 500);
}

const realServe = Deno.serve.bind(Deno);
const server = realServe({ port: 0, hostname: "127.0.0.1", onListen: () => {} }, backend);
const origin = `http://127.0.0.1:${(server.addr as Deno.NetAddr).port}`;
Deno.env.set("SUPABASE_URL", origin);
Deno.env.set("SUPABASE_ANON_KEY", "anon-test-key");
Deno.env.set("LOVABLE_API_KEY", "test-only");
Deno.env.delete("SUPABASE_SERVICE_ROLE_KEY");

const realFetch = globalThis.fetch;
globalThis.fetch = (input: Request | URL | string, init?: RequestInit) => {
  const target = new URL(input instanceof Request ? input.url : String(input));
  if (target.origin === origin) return realFetch(input, init);
  if (target.host !== "ai.gateway.lovable.dev") {
    log.external.push(target.href);
    return Promise.reject(new Error("external fetch blocked in test"));
  }
  log.provider++;
  knobs.duringProvider?.();
  if (knobs.providerFails) return Promise.resolve(new Response("upstream down", { status: 500 }));
  const prompt = JSON.stringify(JSON.parse(String(init?.body)).messages);
  const content = prompt.includes("Ты — инженер ПТО")
    ? JSON.stringify([
      { position: 1, name: "Щебень фр. 20-40 мм ГОСТ 8267-93", unit: "м³", quantity: 12.5 },
      { position: 2, name: "Геотекстиль плотностью 300 г/м²", unit: "м²", quantity: 40 },
      { position: 3, name: "Бетон тяжёлый класса В25", unit: "м³", quantity: 3 },
    ])
    : prompt.includes("определи его тип") ? '{"type":"MR","scores":{"MR":3}}' : '{"section_name":"ОВ","doc_type":"statement","confidence":0.9}';
  return Promise.resolve(json({ choices: [{ finish_reason: "stop", message: { content } }] }));
};

type Handler = (request: Request) => Promise<Response>;
async function load(name: string): Promise<Handler> {
  let captured: Handler | undefined;
  // deno-lint-ignore no-explicit-any
  (Deno as any).serve = (handler: Handler) => { captured = handler; return {}; };
  await import(`../${name}/index.ts`);
  // deno-lint-ignore no-explicit-any
  (Deno as any).serve = realServe;
  return captured!;
}
const recognize = await load("recognize-materials");
const classify = await load("classify-document");

async function call(handler: Handler, user: string | null, body: unknown, rawToken?: string) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (rawToken ?? user) headers.Authorization = `Bearer ${rawToken ?? jwt(user!)}`;
  const response = await handler(new Request("http://edge.invalid/", { method: "POST", headers, body: JSON.stringify(body) }));
  return { status: response.status, body: await response.json() };
}
const snapshot = () => JSON.stringify([db.material_statement_items, db.material_statements]);
const untouched = (before: string, providerCalls = 0) => {
  assertEquals(snapshot(), before, "stored rows changed");
  assertEquals(log.mutations, [], "a write was attempted");
  assertEquals(log.external, [], "an external URL was fetched");
  assertEquals(log.provider, providerCalls, "unexpected provider calls");
};
const base = { statementId: ST_A, organizationId: A, objectId: OBJ_A, fileName: "doc.pdf", fileType: "pdf", fileUrl: url(`${A}/2026/${OBJ_A}/incoming/a.pdf`) };
const both: Array<[string, Handler]> = [["recognize-materials", recognize], ["classify-document", classify]];
const it = (name: string, run: () => Promise<void>) => Deno.test({ name, sanitizeOps: false, sanitizeResources: false, fn: async () => { reset(); await run(); } });

for (const [name, handler] of both) {
  it(`1 ${name}: missing or forged token is 401 before the provider`, async () => {
    const before = snapshot();
    assertEquals((await call(handler, null, base)).status, 401);
    assertEquals((await call(handler, null, base, jwt(U.admin).replace(/sig-.*/, "forged"))).status, 401);
    assertEquals((await call(handler, null, base, "not-a-jwt")).status, 401);
    untouched(before);
  });
  it(`2 ${name}: member of B cannot reach a statement of A`, async () => {
    const before = snapshot();
    assertEquals((await call(handler, U.bMember, { ...base, organizationId: B, objectId: OBJ_B })).status, 404);
    assertEquals((await call(handler, U.bMember, { statementId: ST_A })).status, 404);
    untouched(before);
  });
  it(`3 ${name}: body scope that differs from the record is 403`, async () => {
    const before = snapshot();
    assertEquals((await call(handler, U.member, { ...base, organizationId: B })).status, 403);
    assertEquals((await call(handler, U.member, { ...base, objectId: OBJ_A2 })).status, 403);
    assertEquals((await call(handler, U.member, { ...base, statementId: "x" })).status, 400);
    untouched(before);
  });
  it(`4 ${name}: member without the section permission is 403`, async () => {
    const before = snapshot();
    assertEquals((await call(handler, U.noperm, base)).status, 403);
    untouched(before);
  });
  it(`5 ${name}: parent "project" denial overrides the child permission`, async () => {
    const before = snapshot();
    assertEquals((await call(handler, U.parentDenied, base)).status, 403);
    untouched(before);
  });
  it(`6 ${name}: inactive member is refused although storage policy would let the file through`, async () => {
    const before = snapshot();
    assert([403, 404].includes((await call(handler, U.inactive, base)).status));
    assertEquals(log.storage, []);
    untouched(before);
  });
  it(`7 ${name}: unavailable permission RPC fails closed with 503`, async () => {
    const before = snapshot();
    knobs.rpcBroken = true;
    assertEquals((await call(handler, U.admin, base)).status, 503);
    assertEquals(log.storage, []);
    untouched(before);
  });
  it(`9 ${name}: record whose file is not bound to it is 422`, async () => {
    const bad = [
      "https://evil.invalid/a.pdf",
      url(`${A}/2026/${OBJ_A}/incoming/a.pdf`, "request-documents"),
      url(`${B}/2026/${OBJ_B}/incoming/b.pdf`),
      url(`${A}/2026/${OBJ_A2}/incoming/a.pdf`),
      url(`${A}/2026/${OBJ_A}/../${OBJ_A}/a.pdf`),
      url(`${A}/2026/${OBJ_A}/incoming/a.exe`),
      null,
    ];
    for (const file_url of bad) {
      reset();
      db.material_statements[0].file_url = file_url;
      const before = snapshot();
      assertEquals((await call(handler, U.admin, base)).status, 422, String(file_url));
      assertEquals(log.storage, []);
      untouched(before);
    }
  });
}

it("8 body fileUrl pointing elsewhere is ignored; only the bound file is read", async () => {
  const before = snapshot();
  for (const fileUrl of ["https://evil.invalid/steal.pdf", url(`${B}/2026/${OBJ_B}/incoming/b.pdf`)]) {
    assertEquals((await call(recognize, U.member, { ...base, fileUrl })).status, 200);
  }
  assertEquals(new Set(log.storage), new Set([`material-statements/${A}/2026/${OBJ_A}/incoming/a.pdf`]));
  assertEquals(log.external, []);
  assertEquals(snapshot(), before);
});
it("9b a stored file that is not a PDF is 422 before the provider", async () => {
  db.files.set(`${A}/2026/${OBJ_A}/incoming/a.pdf`, new TextEncoder().encode("<html>not a pdf</html>"));
  const before = snapshot();
  assertEquals((await call(recognize, U.admin, base)).status, 422);
  untouched(before);
});
it("10 provider failure after extraction started leaves stored rows intact", async () => {
  const before = snapshot();
  knobs.providerFails = true;
  const result = await call(recognize, U.member, base);
  assertEquals(result.status, 500);
  assert(result.body.error);
  assert(log.provider > 0);
  assertEquals(snapshot(), before);
  assertEquals(log.mutations, []);
});
it("11 a purchase created during extraction survives; no stored row is replaced", async () => {
  const before = snapshot();
  knobs.duringProvider = () => { db.material_statement_items[1].procurement_request_id = REQ; };
  assertEquals((await call(recognize, U.member, base)).status, 200);
  const expected = JSON.parse(before);
  expected[0][1].procurement_request_id = REQ;
  assertEquals(snapshot(), JSON.stringify(expected));
  assertEquals(log.mutations, []);
});
it("12 concurrent and repeated requests never change stored rows", async () => {
  const before = snapshot();
  const [first, second] = await Promise.all([call(recognize, U.member, base), call(recognize, U.admin, base)]);
  const third = await call(recognize, U.member, base);
  for (const result of [first, second, third]) {
    assertEquals(result.status, 200);
    assertEquals(Object.keys(result.body).sort(), Object.keys(first.body).sort());
  }
  assertEquals(first.body.materials, third.body.materials);
  assertEquals(snapshot(), before);
  assertEquals(log.mutations, []);
});
it("13 classification never returns a section or folder of another object or organization", async () => {
  db.material_sections[0].object_id = OBJ_A2; // only out-of-scope sections named "ОВ" remain
  db.material_sections.push({ id: "sec-b-ov", name: "ОВ", object_id: OBJ_B, organization_id: B });
  db.material_folders.push({ id: "f-b", section_id: "sec-b-ov", object_id: OBJ_B, organization_id: B, type: "materials" });
  const before = snapshot();
  const result = await call(classify, U.member, { ...base, fileName: "ОВ ведомость.pdf" });
  assertEquals(result.status, 200);
  assertEquals(result.body.sectionId, null);
  assertEquals(result.body.folderId, null);
  assertEquals(snapshot(), before);
  assertEquals(log.mutations, []);
});
it("14 permitted users get the previous response keys plus prepare flags", async () => {
  const before = snapshot();
  for (const user of [U.admin, U.member]) {
    const recognized = await call(recognize, user, base);
    assertEquals(recognized.status, 200);
    assertEquals(Object.keys(recognized.body).sort(),
      ["count", "detectedSourceType", "materials", "missingPositions", "mode", "saved", "success", "typeScores", "warnings"]);
    assertEquals([recognized.body.success, recognized.body.count, recognized.body.mode, recognized.body.saved], [true, 3, "prepare", false]);
    assert(recognized.body.materials.every((m: Row) => m.name && m.quantity && "confidence" in m));
    const classified = await call(classify, user, { ...base, fileName: "ОВ ведомость.pdf" });
    assertEquals(classified.status, 200);
    assertEquals(Object.keys(classified.body).sort(),
      ["classificationStatus", "confidence", "docType", "folderId", "method", "mode", "saved", "sectionId", "sectionName", "success"]);
    assertEquals([classified.body.sectionId, classified.body.folderId, classified.body.saved], [SEC_A, "f-a", false]);
  }
  assertEquals(snapshot(), before);
  assertEquals(log.mutations, []);
  assertEquals(log.external, []);
});
it("15 handler sources contain no service role, body URL fetch or row writes", async () => {
  for (const name of ["recognize-materials", "classify-document"]) {
    const source = await Deno.readTextFile(new URL(`../${name}/index.ts`, import.meta.url));
    for (const banned of ["SERVICE_ROLE", ".delete(", ".update(", ".upsert(", ".insert(", "save_material_statement_rows", "fetch(fileUrl", "fetch(url", "createSignedUrl"]) {
      assert(!source.includes(banned), `${name} contains ${banned}`);
    }
    assertEquals([...source.matchAll(/fetch\(\s*"([^"]+)"/g)].map(m => m[1]).filter(u => !u.startsWith("https://ai.gateway.lovable.dev/")), []);
  }
});
