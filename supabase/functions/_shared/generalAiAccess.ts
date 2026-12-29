import { requireAiOrganization } from "./aiOrganizationAccess.ts";
import { isUuid, MaterialAccessError } from "./materialStatementAccess.ts";
export async function generalAiOrganization(db: any, userId: string, requested: unknown, permission = "crm.requests") {
  let org = requested;
  if (org == null) {
    const { data, error } = await db.from("user_organizations").select("organization_id")
      .eq("user_id",userId).eq("is_active",true).limit(2);
    if (error) throw new MaterialAccessError(503, "Проверка доступа недоступна.");
    if (data?.length !== 1) throw new MaterialAccessError(400, "Укажите организацию.");
    org = data[0].organization_id;
  }
  if (!isUuid(org)) throw new MaterialAccessError(400, "Некорректная организация.");
  if (permission === "planner") {
    const result = await db.rpc("user_has_planner_access", { _user_id: userId, _org_id: org });
    if (result.error) throw new MaterialAccessError(503, "Проверка доступа недоступна.");
    if (result.data !== true) throw new MaterialAccessError(403, "Нет доступа к планировщику.");
  } else {
    await requireAiOrganization(db,userId,org,permission);
  }
  return org;
}
