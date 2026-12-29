// All database/storage operations must use the caller's JWT client.
export class MaterialAccessError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: unknown): value is string => typeof value === "string" && uuid.test(value);

export function materialStoragePath(fileUrl: unknown, baseUrl: string, org: string, object: string | null): string {
  const invalid = () => { throw new MaterialAccessError(422, "Некорректный путь исходного файла."); };
  if (typeof fileUrl !== "string" || !isUuid(org) || (object !== null && !isUuid(object))) return invalid();
  // Reject traversal before URL parsing can normalize it away.
  if (/(?:^|\/)(?:\.|%2e)(?:\.|%2e)?(?:\/|\?|#|$)/i.test(fileUrl) || /%2f|%5c|\\/i.test(fileUrl)) return invalid();
  let url: URL;
  try { url = new URL(fileUrl); if (url.origin !== new URL(baseUrl).origin || url.username || url.password) return invalid(); }
  catch { return invalid(); }
  const match = url.pathname.match(/^\/storage\/v1\/object\/(?:public|sign|authenticated)\/material-statements\/(.+)$/);
  if (!match) return invalid();
  let parts: string[];
  try { parts = match[1].split("/").map(decodeURIComponent); } catch { return invalid(); }
  if (parts.length < 4 || parts.some(p => !p || p === "." || p === ".." || /[\/\\\u0000-\u001f]/.test(p)) ||
      parts[0].toLowerCase() !== org.toLowerCase() || (object === null ? !/^\d{4}$/.test(parts[1]) || !isUuid(parts[2])
        : parts[2].toLowerCase() !== object.toLowerCase())) return invalid();
  return parts.join("/");
}

export async function authorizeMaterialStatement(db: any, userId: string, statementId: unknown, baseUrl: string,
  expected: { organizationId?: unknown; objectId?: unknown; path?: unknown } = {}) {
  if (!isUuid(userId) || !isUuid(statementId)) throw new MaterialAccessError(400, "Некорректный идентификатор ведомости.");
  for (const value of [expected.organizationId, expected.objectId]) {
    if (value !== undefined && !isUuid(value)) throw new MaterialAccessError(400, "Некорректный идентификатор.");
  }
  const { data: statement, error } = await db.from("material_statements")
    .select("id,organization_id,object_id,file_url,file_type,file_name").eq("id", statementId).maybeSingle();
  if (error || !statement) throw new MaterialAccessError(404, "Ведомость недоступна.");
  const org = statement.organization_id, object = statement.object_id;
  if (!isUuid(org) || !isUuid(object) ||
    (expected.organizationId !== undefined && expected.organizationId !== org) ||
    (expected.objectId !== undefined && expected.objectId !== object)) throw new MaterialAccessError(403, "Нет доступа к ведомости.");
  const check = async (name: string, args: Record<string, string>) => {
    const result = await db.rpc(name, args);
    if (result.error) throw new MaterialAccessError(503, "Проверка прав недоступна.");
    return result.data === true;
  };
  if (!await check("user_has_org_access", { _user_id: userId, _org_id: org }) ||
      !await check("user_has_permission", { _user_id: userId, _org_id: org, _permission_key: "project.material_statements" }))
    throw new MaterialAccessError(403, "Нет права на ведомости.");
  if (!await check("user_is_org_admin", { _user_id: userId, _org_id: org })) {
    const { data, error: permissionError } = await db.from("user_permissions").select("allowed")
      .eq("user_id", userId).eq("organization_id", org).eq("permission_key", "project").maybeSingle();
    if (permissionError) throw new MaterialAccessError(503, "Проверка прав недоступна.");
    if (data?.allowed === false) throw new MaterialAccessError(403, "Нет права на раздел проекта.");
  }
  const { data: project, error: projectError } = await db.from("material_objects")
    .select("id").eq("id", object).eq("organization_id", org).maybeSingle();
  if (projectError || !project) throw new MaterialAccessError(403, "Объект недоступен.");
  const path = materialStoragePath(statement.file_url, baseUrl, org, object);
  if (expected.path !== undefined && expected.path !== path) throw new MaterialAccessError(403, "Файл не принадлежит ведомости.");
  return { statement, path };
}

export async function downloadMaterialPdf(db: any, path: string, maxBytes = 45 * 1024 * 1024): Promise<Uint8Array> {
  const { data, error } = await db.storage.from("material-statements").download(path);
  if (error || !data) throw new MaterialAccessError(404, "Исходный файл недоступен.");
  if (data.size > maxBytes) throw new MaterialAccessError(413, "Файл слишком большой.");
  const bytes = new Uint8Array(await data.arrayBuffer());
  if (bytes.length < 5 || new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-")
    throw new MaterialAccessError(422, "Ожидается PDF.");
  return bytes;
}

export function materialErrorResponse(error: unknown, headers: Record<string, string>) {
  const status = error instanceof MaterialAccessError ? error.status : 500;
  const message = error instanceof MaterialAccessError ? error.message : "Не удалось выполнить запрос.";
  return Response.json({ error: message }, { status, headers });
}
