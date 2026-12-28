import { requireAiOrganization } from "./aiOrganizationAccess.ts";
import { isUuid, MaterialAccessError } from "./materialStatementAccess.ts";
export async function generalAiOrganization(db: any, userId: string, requested: unknown) {
  let org = requested;
  if (org == null) {
    const { data, error } = await db.from("user_organizations").select("organization_id")
      .eq("user_id",userId).eq("is_active",true).limit(2);
    if (error) throw new MaterialAccessError(503, "Проверка доступа недоступна.");
    if (data?.length !== 1) throw new MaterialAccessError(400, "Укажите организацию.");
    org = data[0].organization_id;
  }
  if (!isUuid(org)) throw new MaterialAccessError(400, "Некорректная организация.");
  await requireAiOrganization(db,userId,org,"crm.requests");
  return org;
}
