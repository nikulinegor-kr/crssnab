import { createClient } from "npm:@supabase/supabase-js@2";
import { MaterialAccessError, isUuid } from "./materialStatementAccess.ts";

export async function materialUserClient(request: Request) {
  const header = request.headers.get("Authorization");
  if (!header?.startsWith("Bearer ") || !header.slice(7).trim())
    throw new MaterialAccessError(401, "Требуется вход.");
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_ANON_KEY");
  if (!url || !key) throw new MaterialAccessError(503, "Сервис доступа не настроен.");
  const db = createClient(url, key, { global: { headers: { Authorization: header } } });
  const { data, error } = await db.auth.getClaims(header.slice(7));
  const userId = data?.claims?.sub;
  if (error || !isUuid(userId)) throw new MaterialAccessError(401, "Сессия истекла.");
  return { db, userId, url };
}
