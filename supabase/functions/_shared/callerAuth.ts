// Общие серверные проверки вызывающего для функций, которые раньше доверяли телу запроса.
// Служебный вызов — только с service-role ключом; пользователь — только с проверенным JWT.
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";

export function bearerToken(req: Request): string | null {
  const header = req.headers.get("Authorization") ?? "";
  if (!header.toLowerCase().startsWith("bearer ")) return null;
  const token = header.slice(7).trim();
  return token || null;
}

/** true только для внутренних вызовов между функциями с service-role ключом. */
export function isServiceCall(req: Request): boolean {
  const token = bearerToken(req);
  return !!token && !!SERVICE_KEY && token === SERVICE_KEY;
}

export function adminClient(): SupabaseClient {
  return createClient(SUPABASE_URL, SERVICE_KEY);
}

export interface Caller {
  userId: string;
  /** Клиент с токеном пользователя: все чтения идут через RLS. */
  client: SupabaseClient;
}

export async function authenticateUser(req: Request): Promise<Caller | null> {
  const token = bearerToken(req);
  if (!token || token === SERVICE_KEY || !ANON_KEY) return null;
  const client = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data, error } = await client.auth.getClaims(token);
  const userId = data?.claims?.sub;
  if (error || typeof userId !== "string" || !userId) return null;
  return { userId, client };
}

type AccessRpc = "user_has_org_access" | "user_is_org_admin" | "user_can_edit_requests";

/** Проверка членства/роли на сервере. Ошибка проверки = отказ (fail-closed). */
export async function hasOrgRight(
  admin: SupabaseClient,
  rpc: AccessRpc,
  userId: string,
  orgId: unknown,
): Promise<boolean> {
  if (typeof orgId !== "string" || !UUID_RE.test(orgId)) return false;
  const { data, error } = await admin.rpc(rpc, { _user_id: userId, _org_id: orgId });
  return !error && data === true;
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface StorageRef {
  bucket: string;
  path: string;
}

/**
 * Разбирает ссылку на файл хранилища этого проекта.
 * Любой другой адрес (чужой хост, не /storage/v1/object/) возвращает null,
 * поэтому сервер никогда не ходит по адресу, присланному вызывающим.
 */
export function parseProjectStorageUrl(raw: unknown): StorageRef | null {
  if (typeof raw !== "string" || raw.length > 4000) return null;
  let url: URL;
  let base: URL;
  try {
    url = new URL(raw);
    base = new URL(SUPABASE_URL);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.host !== base.host) return null;
  const match = url.pathname.match(/^\/storage\/v1\/object\/(?:public\/|sign\/|authenticated\/)?([^/]+)\/(.+)$/);
  if (!match) return null;
  let path: string;
  try {
    path = decodeURIComponent(match[2]);
  } catch {
    return null;
  }
  if (!path || path.split("/").some((part) => part === ".." || part === "." || part === "")) return null;
  return { bucket: match[1], path };
}

/** Скачивает файл хранилища от имени пользователя (политики хранилища применяются). */
export async function downloadAsUser(
  caller: Caller,
  ref: StorageRef,
  maxBytes = 25 * 1024 * 1024,
): Promise<ArrayBuffer | null> {
  const { data, error } = await caller.client.storage.from(ref.bucket).download(ref.path);
  if (error || !data || data.size > maxBytes) return null;
  return await data.arrayBuffer();
}

/**
 * true для плановых и внутренних вызовов: service-role ключ или закрытый ключ расписания
 * в заголовке x-cron-hook (сверяется в базе, значение наружу не возвращается).
 */
export async function isSchedulerCall(req: Request): Promise<boolean> {
  if (isServiceCall(req)) return true;
  const hook = req.headers.get("x-cron-hook") ?? "";
  if (!hook || hook.length > 512) return false;
  const { data, error } = await adminClient().rpc("verify_push_hook_secret", { candidate: hook });
  return !error && data === true;
}

/** true, если у пользователя есть хотя бы одно действующее членство в организации. */
export async function isActiveMember(userId: string): Promise<boolean> {
  const { data, error } = await adminClient()
    .from("user_organizations")
    .select("organization_id")
    .eq("user_id", userId)
    .eq("is_active", true)
    .limit(1);
  return !error && (data?.length ?? 0) > 0;
}

export function forbidden(headers: Record<string, string>, status = 403): Response {
  return new Response(JSON.stringify({ error: status === 401 ? "unauthorized" : "forbidden" }), {
    status,
    headers: { ...headers, "Content-Type": "application/json" },
  });
}
