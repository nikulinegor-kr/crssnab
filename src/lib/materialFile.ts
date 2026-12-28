import { materialStoragePath } from "../../supabase/functions/_shared/materialStatementAccess";
import type { SupabaseClient } from "@supabase/supabase-js";

export function statementPath(db: Pick<SupabaseClient, "storage">, url: string, org: string, object: string | null) {
  const base = db.storage.from("material-statements").getPublicUrl("base").data.publicUrl;
  return materialStoragePath(url, base, org, object);
}

export async function readStatementFile(db: Pick<SupabaseClient, "storage">, url: string, org: string, object: string | null) {
  const path = statementPath(db, url, org, object);
  const { data, error } = await db.storage.from("material-statements").download(path);
  if (error || !data) throw new Error("Не удалось скачать ведомость. Проверьте доступ к файлу.");
  return data;
}

export async function saveStatementFile(db: Pick<SupabaseClient, "storage">, url: string, org: string, object: string | null, name: string) {
  const blob = await readStatementFile(db, url, org, object);
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  try {
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  }
}
