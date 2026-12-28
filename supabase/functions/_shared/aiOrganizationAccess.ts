import { isUuid, MaterialAccessError } from "./materialStatementAccess.ts";

export async function requireAiOrganization(db: any, userId: string, organizationId: unknown, permission: string) {
  if (!isUuid(organizationId)) throw new MaterialAccessError(400, "Некорректная организация.");
  for (const [name, args] of [
    ["user_has_org_access", { _user_id: userId, _org_id: organizationId }],
    ["user_has_permission", { _user_id: userId, _org_id: organizationId, _permission_key: permission }],
  ] as const) {
    const { data, error } = await db.rpc(name, args);
    if (error) throw new MaterialAccessError(503, "Проверка прав недоступна.");
    if (data !== true) throw new MaterialAccessError(403, "Нет доступа к организации или разделу.");
  }
  const parent = permission.split(".")[0];
  const admin = await db.rpc("user_is_org_admin", { _user_id: userId, _org_id: organizationId });
  if (admin.error) throw new MaterialAccessError(503, "Проверка прав недоступна.");
  if (!admin.data) {
    const { data, error } = await db.from("user_permissions").select("allowed")
      .eq("user_id", userId).eq("organization_id", organizationId).eq("permission_key", parent).maybeSingle();
    if (error) throw new MaterialAccessError(503, "Проверка прав недоступна.");
    if (data?.allowed === false) throw new MaterialAccessError(403, "Нет доступа к разделу.");
  }
}

export function kpStoragePath(value: unknown, base: string, org: string): string {
  const fail = () => { throw new MaterialAccessError(422, "Некорректный путь КП."); };
  if (typeof value !== "string" || !isUuid(org) || /%2f|%5c|\\|(?:^|\/)(?:\.|%2e)(?:\.|%2e)?(?:\/|\?|#|$)/i.test(value)) return fail();
  let url: URL;
  try { url = new URL(value); if (url.origin !== new URL(base).origin || url.username || url.password) return fail(); }
  catch { return fail(); }
  const match = url.pathname.match(/^\/storage\/v1\/object\/(?:public|sign|authenticated)\/material-statements\/(.+)$/);
  if (!match) return fail();
  let parts: string[];
  try { parts = match[1].split("/").map(decodeURIComponent); } catch { return fail(); }
  if (parts.length !== 3 || parts[0].toLowerCase() !== org.toLowerCase() || parts[1] !== "kp" ||
      !parts[2] || parts[2] === "." || parts[2] === ".." || /[\/\\\u0000-\u001f]/.test(parts[2])) return fail();
  return parts.join("/");
}

export function receiptStoragePath(value: unknown, base: string, org: string): string {
  const fail = () => { throw new MaterialAccessError(422, "Некорректный путь квитанции."); };
  if (typeof value !== "string" || !isUuid(org) || /%2f|%5c|\\|(?:^|\/)(?:\.|%2e)(?:\.|%2e)?(?:\/|\?|#|$)/i.test(value)) return fail();
  let url: URL;
  try { url = new URL(value); if (url.origin !== new URL(base).origin || url.username || url.password) return fail(); }
  catch { return fail(); }
  const match = url.pathname.match(/^\/storage\/v1\/object\/(?:public|sign|authenticated)\/request-documents\/(.+)$/);
  if (!match) return fail();
  let parts: string[];
  try { parts = match[1].split("/").map(decodeURIComponent); } catch { return fail(); }
  if (parts.length !== 4 || parts[0] !== "receipts" || parts[1].toLowerCase() !== org.toLowerCase() ||
      !/^\d{4}-\d{2}$/.test(parts[2]) || !parts[3] || parts.some(p => p === "." || p === ".." || /[\/\\\u0000-\u001f]/.test(p))) return fail();
  return parts.join("/");
}
