// Stage 1A guard for the legacy material-statement AI handlers.
// Import-free on purpose: the caller injects a user-token client, so this file
// runs unchanged in Deno (edge) and in bun tests. It performs reads only.

export const STATEMENT_BUCKET = "material-statements";
export const STATEMENT_PERMISSION = "project.material_statements";
export const PARENT_PERMISSION = "project";
export const MAX_SOURCE_PDF_BYTES = 45 * 1024 * 1024;

export class AccessError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = "AccessError";
  }
}

// deno-lint-ignore no-explicit-any
type Client = any;

export interface StatementRecord {
  id: string;
  organization_id: string;
  object_id: string;
  file_url: string | null;
  file_type: string | null;
}

export interface StatementAccess {
  userId: string;
  statement: StatementRecord;
  path: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$|^00000000-0000-0000-0000-[0-9a-f]{12}$/i;
const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);

export function bearerToken(header: string | null | undefined): string {
  const match = /^Bearer\s+(\S+)$/i.exec(header ?? "");
  if (!match) throw new AccessError(401, "Требуется вход");
  return match[1];
}

export function parseScopeBody(body: unknown): { statementId: string; organizationId?: string; objectId?: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new AccessError(400, "Некорректный запрос");
  const { statementId, organizationId, objectId } = body as Record<string, unknown>;
  if (!isUuid(statementId)) throw new AccessError(400, "statementId обязателен");
  for (const value of [organizationId, objectId]) {
    if (value !== undefined && value !== null && !isUuid(value)) throw new AccessError(400, "Некорректный идентификатор");
  }
  return {
    statementId: statementId.toLowerCase(),
    organizationId: isUuid(organizationId) ? organizationId.toLowerCase() : undefined,
    objectId: isUuid(objectId) ? objectId.toLowerCase() : undefined,
  };
}

/** Binds the stored file to its record: own bucket, org as 1st folder, object as 3rd folder. */
export function parseStatementSource(statement: StatementRecord, allowedTypes: readonly string[] = ["pdf"]): string {
  const unavailable = new AccessError(422, "Исходный файл недоступен");
  const type = (statement.file_type ?? "").toLowerCase();
  if (!allowedTypes.includes(type)) throw unavailable;
  const match = /\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/?#]+)\/([^?#]+)/.exec(statement.file_url ?? "");
  if (!match || match[1] !== STATEMENT_BUCKET) throw unavailable;
  let path: string;
  try { path = decodeURIComponent(match[2]); } catch { throw unavailable; }
  const segments = path.split("/");
  if (segments.length < 4 || segments.some(part => !part || part === "." || part === ".." || /[\\\u0000-\u001f]/.test(part))) throw unavailable;
  if (segments[0].toLowerCase() !== statement.organization_id.toLowerCase()) throw unavailable;
  if (segments[2].toLowerCase() !== statement.object_id.toLowerCase()) throw unavailable;
  const extension = /\.([a-z0-9]+)$/i.exec(segments[segments.length - 1])?.[1]?.toLowerCase() ?? "";
  if (type === "pdf" ? extension !== "pdf" : !["xlsx", "xls"].includes(extension)) throw unavailable;
  return path;
}

async function strictRpc(client: Client, name: string, args: Record<string, string>): Promise<boolean> {
  let result;
  try { result = await client.rpc(name, args); } catch { throw new AccessError(503, "Проверка прав недоступна"); }
  if (!result || result.error || typeof result.data !== "boolean") throw new AccessError(503, "Проверка прав недоступна");
  return result.data;
}

/**
 * Every check that must pass before the model provider is called.
 * `client` must be created with the caller's JWT so RLS applies to each read.
 */
export async function authorizeStatement(
  client: Client, token: string, body: unknown, allowedTypes: readonly string[] = ["pdf"],
): Promise<StatementAccess> {
  let claims;
  try { claims = await client.auth.getClaims(token); } catch { throw new AccessError(401, "Требуется вход"); }
  const userId = claims?.data?.claims?.sub;
  if (claims?.error || !isUuid(userId)) throw new AccessError(401, "Требуется вход");

  const scope = parseScopeBody(body);

  const found = await client.from("material_statements")
    .select("id, organization_id, object_id, file_url, file_type")
    .eq("id", scope.statementId).maybeSingle();
  if (found.error) throw new AccessError(503, "Проверка доступа недоступна");
  const statement = found.data as StatementRecord | null;
  if (!statement || !isUuid(statement.organization_id) || !isUuid(statement.object_id)) throw new AccessError(404, "Ведомость недоступна");

  const org = statement.organization_id;
  if (scope.organizationId && scope.organizationId !== org.toLowerCase()) throw new AccessError(403, "Нет доступа");
  if (scope.objectId && scope.objectId !== statement.object_id.toLowerCase()) throw new AccessError(403, "Нет доступа");

  const object = await client.from("material_objects").select("id, organization_id")
    .eq("id", statement.object_id).maybeSingle();
  if (object.error) throw new AccessError(503, "Проверка доступа недоступна");
  if (!object.data || object.data.organization_id !== org) throw new AccessError(403, "Нет доступа");

  if (!await strictRpc(client, "user_has_org_access", { _user_id: userId, _org_id: org })) throw new AccessError(403, "Нет доступа");
  if (!await strictRpc(client, "user_has_permission", { _user_id: userId, _org_id: org, _permission_key: STATEMENT_PERMISSION })) {
    throw new AccessError(403, "Нет доступа к ведомостям материалов");
  }
  if (!await strictRpc(client, "user_is_org_admin", { _user_id: userId, _org_id: org })) {
    const parent = await client.from("user_permissions").select("allowed")
      .eq("user_id", userId).eq("organization_id", org).eq("permission_key", PARENT_PERMISSION).maybeSingle();
    if (parent.error) throw new AccessError(503, "Проверка прав недоступна");
    if (parent.data && parent.data.allowed !== true) throw new AccessError(403, "Нет доступа к ведомостям материалов");
  }

  return { userId, statement, path: parseStatementSource(statement, allowedTypes) };
}

/** Downloads the bound file with the caller's token (storage RLS) and verifies it is a PDF. */
export async function loadStatementPdf(client: Client, path: string, maxBytes = MAX_SOURCE_PDF_BYTES): Promise<Uint8Array> {
  let result;
  try { result = await client.storage.from(STATEMENT_BUCKET).download(path); } catch { result = null; }
  if (!result || result.error || !result.data) throw new AccessError(422, "Исходный файл недоступен");
  if (result.data.size > maxBytes) {
    throw new AccessError(413, "Файл слишком большой для распознавания в облаке (макс. 45 МБ). Сожмите или разбейте PDF.");
  }
  const bytes = new Uint8Array(await result.data.arrayBuffer());
  if (bytes.length < 5 || bytes[0] !== 0x25 || bytes[1] !== 0x50 || bytes[2] !== 0x44 || bytes[3] !== 0x46) {
    throw new AccessError(422, "Исходный файл недоступен");
  }
  return bytes;
}

export interface SectionRow { id: string; name: string; object_id: string; organization_id: string }

/** Sections that provably belong to the statement's object and organization. */
export async function loadScopedSections(client: Client, statement: StatementRecord): Promise<SectionRow[]> {
  const { data, error } = await client.from("material_sections").select("id, name, object_id, organization_id")
    .eq("object_id", statement.object_id).eq("organization_id", statement.organization_id);
  if (error) throw new AccessError(503, "Проверка доступа недоступна");
  return ((data ?? []) as SectionRow[]).filter(row =>
    row.object_id === statement.object_id && row.organization_id === statement.organization_id);
}

/** A folder is returned only when it sits in the given section of the same object and organization. */
export async function findScopedFolder(
  client: Client, statement: StatementRecord, sectionId: string, type: string,
): Promise<string | null> {
  const { data, error } = await client.from("material_folders").select("id, section_id, object_id, organization_id, type")
    .eq("section_id", sectionId).eq("type", type)
    .eq("object_id", statement.object_id).eq("organization_id", statement.organization_id).limit(1);
  if (error) return null;
  const row = (data ?? [])[0];
  return row && row.section_id === sectionId && row.object_id === statement.object_id
    && row.organization_id === statement.organization_id ? row.id : null;
}

/** Stage 1A handlers are PREPARE-only: they return a preview and never write. */
export const PREPARE_FLAGS = { mode: "prepare", saved: false } as const;

export function errorResponse(error: unknown, headers: Record<string, string>): Response {
  const known = error instanceof AccessError;
  return new Response(
    JSON.stringify({ error: error instanceof Error ? error.message : "Unknown error" }),
    { status: known ? error.status : 500, headers: { ...headers, "Content-Type": "application/json" } },
  );
}
