export function internalCaller(headers: Headers, key?: string) {
  return !!key && headers.get("authorization") === "Bearer " + key;
}

export function verifiedMax(headers: Headers, secret?: string) {
  return !!secret && headers.get("X-Max-Bot-Api-Secret") === secret;
}

type Callback = {
  source: string; request_id: string; chat_id: string | number; message_id: string | number;
  executor_id?: string; choice?: string; action?: string;
};

export async function callbackOrg(db: any, body: Callback, kind: "assign" | "invoice") {
  const { source, chat_id, message_id, request_id, executor_id, choice, action } = body;
  if (!["telegram", "max"].includes(source) || !chat_id || !message_id ||
    typeof request_id !== "string" || !request_id ||
    (kind === "assign" && (typeof executor_id !== "string" || !executor_id)) ||
    (kind === "invoice" && (action !== "cancel" &&
      (!(action === "select" || action === "confirm") || !(choice === "pay" || choice === "to"))))) return null;
  const { data: row, error } = await db.from("notification_queue")
    .select("organization_id,payload")
    .eq("platform", source).eq("group_id", String(chat_id))
    .eq("provider_message_id", String(message_id)).eq("status", "delivered")
    .eq("entity_type", "request").eq("entity_id", request_id)
    .eq("event_type", kind === "assign" ? "request.incoming" : "invoice.created")
    .maybeSingle();
  if (error || !row?.organization_id || !Array.isArray(row.payload?.buttons)) return null;
  const allowed = row.payload.buttons.some((b: {id?: string; data?: string} | null) =>
    kind === "assign" ? b?.id === executor_id && !b?.data :
      (action === "cancel" ? ["pay", "to"] : [choice]).some(c => b?.data === "invroute:" + request_id + ":" + c));
  if (!allowed) return null;
  const { data, error: readError } = await db.from("requests").select("id")
    .eq("id", request_id).eq("organization_id", row.organization_id).maybeSingle();
  return !readError && data ? row.organization_id as string : null;
}

// Payment callbacks require a unique CRM identity and the configured chat.
export async function telegramEditor(db:any, org:string, telegramId:number | undefined, chatId:number, invoice:boolean, deletion?: {created_by:string | null}) {
  if (!org || !telegramId || !chatId) return false;
  const {data:settings,error} = await db.from("telegram_settings").select("chat_id,invoice_chat_id")
    .eq("organization_id",org).maybeSingle();
  if (error || !settings || String(chatId) !== String(invoice ? settings.invoice_chat_id : settings.chat_id)) return false;
  const {data:user,error:identityError} = await db.from("profiles").select("id")
    .eq("telegram_user_id",telegramId).maybeSingle();
  if (identityError || !user?.id) return false;
  if (deletion && user.id === deletion.created_by) {
    const membership = await db.rpc("user_has_org_access",{_user_id:user.id,_org_id:org});
    return !membership.error && membership.data === true;
  }
  const rights = await db.rpc(deletion ? "user_is_org_admin" : "user_can_edit_requests",{_user_id:user.id,_org_id:org});
  return !rights.error && rights.data === true;
}
