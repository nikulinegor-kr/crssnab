import { verifiedMax } from "../_shared/verifiedCallback.ts";
// MAX Bot webhook — receives updates from platform-api.max.ru
import { createClient, SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { isSchedulerCall } from "../_shared/callerAuth.ts";

// Закрытый ключ подписки: MAX присылает его в заголовке X-Max-Bot-Api-Secret с каждым событием.
// Без совпадения запрос не обрабатывается — так посторонний не может подделать нажатие кнопки.
const WEBHOOK_SECRET = Deno.env.get("MAX_WEBHOOK_SECRET") ?? "";

/** Переподписка бота на этот адрес с закрытым ключом. Значение ключа никуда не возвращается. */
async function resubscribeWithSecret(): Promise<Record<string, unknown>> {
  const token = Deno.env.get("MAX_BOT_TOKEN");
  if (!token) return { ok: false, error: "MAX_BOT_TOKEN is not configured" };
  if (WEBHOOK_SECRET.length < 5) return { ok: false, error: "MAX_WEBHOOK_SECRET is not configured" };
  const headers = { "Content-Type": "application/json", Authorization: token };
  const ownUrl = `${Deno.env.get("SUPABASE_URL")}/functions/v1/max-webhook`;

  const listRes = await fetch(`${MAX_API}/subscriptions`, { headers });
  const listJson: any = await listRes.json().catch(() => null);
  const current: any[] = Array.isArray(listJson?.subscriptions) ? listJson.subscriptions : [];
  const mine = current.find((s) => typeof s?.url === "string" && s.url === ownUrl);
  const url: string = mine?.url ?? ownUrl;
  const body: Record<string, unknown> = { url, secret: WEBHOOK_SECRET };
  if (Array.isArray(mine?.update_types) && mine.update_types.length) body.update_types = mine.update_types;

  const subRes = await fetch(`${MAX_API}/subscriptions`, { method: "POST", headers, body: JSON.stringify(body) });
  const subJson: any = await subRes.json().catch(() => null);
  return {
    ok: subRes.ok && subJson?.success !== false,
    list_status: listRes.status,
    existing: current.map((s) => ({ url: s?.url, update_types: s?.update_types ?? null, time: s?.time ?? null })),
    subscribed_url: url,
    status: subRes.status,
    success: subJson?.success ?? null,
    message: typeof subJson?.message === "string" ? subJson.message.slice(0, 300) : null,
  };
}

const MAX_API = "https://platform-api.max.ru";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Клиент создаётся ниже без явных дженериков схемы, поэтому тип задаём
// напрямую: ReturnType<typeof createClient> разворачивает таблицы в never.
type SupaClient = SupabaseClient<any, "public", "public", any, any>;
let LAST_AUTH_MODE: "bearer" | "query" = "bearer";

async function maxFetch(
  path: string,
  init?: RequestInit,
  supabase?: SupaClient,
  ctx?: { chatId?: string | null },
) {
  const token = Deno.env.get("MAX_BOT_TOKEN");
  if (!token) throw new Error("MAX_BOT_TOKEN is not configured");

  const tryRequest = async (mode: "bearer" | "query") => {
    let url = `${MAX_API}${path}`;
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...((init?.headers as Record<string, string>) || {}),
    };
    if (mode === "bearer") {
      headers["Authorization"] = token;
    } else {
      const sep = url.includes("?") ? "&" : "?";
      url = `${url}${sep}access_token=${token}`;
    }
    const res = await fetch(url, { ...init, headers });
    const text = await res.text();
    let data: any = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
    return { res, text, data };
  };

  const order: ("bearer" | "query")[] =
    LAST_AUTH_MODE === "bearer" ? ["bearer", "query"] : ["query", "bearer"];

  let last: { res: Response; text: string; data: any } | null = null;
  for (const mode of order) {
    const r = await tryRequest(mode);
    last = r;
    console.log(`MAX API ${init?.method || "GET"} ${path} via ${mode} -> ${r.res.status} ${r.text.slice(0, 500)}`);

    if (supabase) {
      await supabase.from("max_webhook_logs").insert({
        event_type: `api_response:${mode}`,
        group_id: ctx?.chatId || null,
        chat_id: ctx?.chatId || null,
        group_name: null,
        payload: { path, method: init?.method || "GET", status: r.res.status, response: r.data },
      });

      if (ctx?.chatId) {
        await supabase
          .from("max_groups")
          .update({ last_api_status: r.res.status, last_api_at: new Date().toISOString() })
          .eq("group_id", String(ctx.chatId));
      }
    }

    if (r.res.ok) {
      LAST_AUTH_MODE = mode;
      return r.data;
    }
    if (![401, 403, 404].includes(r.res.status)) break;
  }
  throw new Error(`MAX API ${last?.res.status}: ${last?.text}`);
}

async function sendMessage(chatId: string | number, text: string, supabase?: SupaClient, attachments?: any) {
  const body: any = { text };
  if (attachments) body.attachments = attachments;
  return maxFetch(
    `/messages?chat_id=${chatId}`,
    { method: "POST", body: JSON.stringify(body) },
    supabase,
    { chatId: String(chatId) },
  );
}

async function editMessage(
  chatId: string,
  messageId: string | number,
  text: string,
  attachments: any | undefined,
  supabase: SupaClient,
) {
  const body: any = { text };
  if (attachments !== undefined) body.attachments = attachments;
  return maxFetch(
    `/messages?message_id=${encodeURIComponent(String(messageId))}`,
    { method: "PUT", body: JSON.stringify(body) },
    supabase,
    { chatId: String(chatId) },
  );
}

async function deleteMessageMax(
  chatId: string,
  messageId: string | number,
  supabase: SupaClient,
) {
  return maxFetch(
    `/messages?message_id=${encodeURIComponent(String(messageId))}`,
    { method: "DELETE" },
    supabase,
    { chatId: String(chatId) },
  );
}

function deliveryStage1Keyboard(reqId: string) {
  return [{
    type: "inline_keyboard",
    payload: {
      buttons: [
        [{ type: "callback", text: "📦 Получение подтверждено", payload: `delivrcv:${reqId}` }],
        [{ type: "callback", text: "🔄 Изменить статус", payload: `chgstatus:${reqId}` }],
      ],
    },
  }];
}

function deliveryStage2Keyboard(reqId: string) {
  return [{
    type: "inline_keyboard",
    payload: {
      buttons: [
        [{ type: "callback", text: "🟢 Принято без замечаний", payload: `delivok:${reqId}` }],
        [{ type: "callback", text: "🔴 Обнаружено несоответствие", payload: `delivdisc:${reqId}` }],
        [{ type: "callback", text: "🔄 Изменить статус", payload: `chgstatus:${reqId}` }],
      ],
    },
  }];
}

function discrepancyTypeKeyboard(reqId: string) {
  return [{
    type: "inline_keyboard",
    payload: {
      buttons: [
        [{ type: "callback", text: "🔢 Парт-номер", payload: `discrtype:${reqId}:part` }],
        [{ type: "callback", text: "📦 Количество", payload: `discrtype:${reqId}:qty` }],
        [{ type: "callback", text: "❌ Не та позиция", payload: `discrtype:${reqId}:wrong` }],
        [{ type: "callback", text: "💥 Повреждение", payload: `discrtype:${reqId}:damage` }],
      ],
    },
  }];
}

async function getOrgStatusesMax(supabase: SupaClient, orgId: string): Promise<string[]> {
  const { data } = await supabase
    .from("request_statuses")
    .select("name, sort_order")
    .eq("organization_id", orgId)
    .eq("is_active", true)
    .order("sort_order", { ascending: true });
  const list = ((data as any[]) || []).map((s) => s.name as string).filter(Boolean);
  if (list.length === 0) {
    return ["Новая заявка", "В работе", "В пути", "Доставлено в ТК", "Доставлено", "Отменено"];
  }
  return list;
}

function chgStatusKeyboard(reqId: string, statuses: string[]) {
  const rows: any[] = [];
  const slice = statuses.slice(0, 8);
  for (let i = 0; i < slice.length; i++) {
    rows.push([{ type: "callback", text: slice[i].slice(0, 30), payload: `statussel:${reqId}:${i}` }]);
  }
  rows.push([{ type: "callback", text: "↩️ Назад", payload: `chgback:${reqId}` }]);
  return [{ type: "inline_keyboard", payload: { buttons: rows } }];
}

async function loadRequestMax(supabase: SupaClient, reqId: string) {
  const { data } = await supabase
    .from("requests")
    .select("id, organization_id, status, request_number, description")
    .eq("id", reqId)
    .maybeSingle();
  return data as any;
}

function fmtMaxUser(cbUser: any): { username: string; fullName: string; who: string } {
  const username = cbUser?.username || cbUser?.name || "";
  const first = cbUser?.first_name || "";
  const last = cbUser?.last_name || "";
  const fullName = [first, last].filter(Boolean).join(" ").trim();
  const who = username ? `@${username}` : (fullName || "пользователь");
  return { username, fullName, who };
}

async function handleDeliveryCallback(
  supabase: SupaClient,
  payload: string,
  chatId: string,
  messageId: string | number | undefined,
  msgText: string,
  cbUser: any,
): Promise<boolean> {
  const [prefix, reqId, extra] = payload.split(":");
  if (!reqId) return false;
  const req = await loadRequestMax(supabase, reqId);
  if (!req || !chatId || !messageId) return false;
  const {data: routes, error: routeError} = await supabase.from("max_groups").select("group_id")
    .eq("group_id",chatId).eq("organization_id",req.organization_id).eq("is_active",true).limit(1);
  if (routeError || !routes?.length) return false;
  const { username, fullName, who } = fmtMaxUser(cbUser);
  const now = new Date().toLocaleString("ru-RU");
  const baseText = msgText || `🧾 Заявка: ${req.description ?? ""}`;

  if (prefix === "delivrcv") {
    await supabase.from("request_activities").insert({
      request_id: req.id,
      organization_id: req.organization_id,
      action: "received_confirmed",
      description: `✅ Получение подтверждено — отметил: ${who}, ${now}`,
    });
    const newText = `${baseText}\n\n✅ Получение подтверждено — отметил: ${who}, ${now}`;
    if (messageId) await editMessage(chatId, messageId, newText, deliveryStage2Keyboard(req.id), supabase);
    else await sendMessage(chatId, newText, supabase, deliveryStage2Keyboard(req.id));
    return true;
  }

  if (prefix === "delivok") {
    const { error: statusError } = await supabase.from("requests").update({ status: "Доставлено" }).eq("id", req.id).eq("organization_id", req.organization_id);
    if (statusError) {
      await sendMessage(chatId, `⚠️ Статус не изменён: ${statusError.message}\nОформите приёмку в CRM.`, supabase);
      return true;
    }
    await supabase.from("request_activities").insert({
      request_id: req.id,
      organization_id: req.organization_id,
      action: "accepted_no_issues",
      description: `🟢 Принято без замечаний — отметил: ${who}, ${now}`,
    });
    const finalText = `${baseText}\n\n🟢 Принято без замечаний — отметил: ${who}, ${now}`;
    if (messageId) { try { await deleteMessageMax(chatId, messageId, supabase); } catch (_) { /* ignore */ } }
    await sendMessage(chatId, finalText, supabase);
    return true;
  }

  if (prefix === "delivdisc") {
    await supabase.from("request_activities").insert({
      request_id: req.id,
      organization_id: req.organization_id,
      action: "discrepancy_found",
      description: `🔴 Обнаружено несоответствие — отметил: ${who}, ${now}`,
    });
    await supabase.from("requests").update({ status: "Несоответствие" }).eq("id", req.id).eq("organization_id", req.organization_id);
    const newText = `${baseText}\n\n🔴 Обнаружено несоответствие — отметил: ${who}, ${now}\n\nВыберите тип несоответствия:`;
    if (messageId) await editMessage(chatId, messageId, newText, discrepancyTypeKeyboard(req.id), supabase);
    else await sendMessage(chatId, newText, supabase, discrepancyTypeKeyboard(req.id));
    return true;
  }

  if (prefix === "discrtype") {
    const typeMap: Record<string, string> = {
      part: "Парт-номер", qty: "Количество", wrong: "Не та позиция", damage: "Повреждение",
    };
    const dType = typeMap[extra || ""] || "Неизвестный тип";
    await supabase.from("request_activities").insert({
      request_id: req.id,
      organization_id: req.organization_id,
      action: "discrepancy_type_selected",
      field_name: "discrepancy_type",
      new_value: dType,
      description: `📋 Тип несоответствия: ${dType} — ${who}, ${now}`,
    });
    await supabase.from("requests")
      .update({ awaiting_comment_from: `discrepancy:${username || fullName}:${dType}` })
      .eq("id", req.id).eq("organization_id", req.organization_id);
    const newText = `${baseText}\n📋 Тип: ${dType}\n\n📝 Опишите проблему следующим сообщением.`;
    if (messageId) await editMessage(chatId, messageId, newText, [], supabase);
    else await sendMessage(chatId, newText, supabase);
    return true;
  }

  if (prefix === "chgstatus") {
    const statuses = await getOrgStatusesMax(supabase, req.organization_id);
    const newText = `${baseText}\n\nВыберите новый статус:`;
    if (messageId) await editMessage(chatId, messageId, newText, chgStatusKeyboard(req.id, statuses), supabase);
    else await sendMessage(chatId, newText, supabase, chgStatusKeyboard(req.id, statuses));
    return true;
  }

  if (prefix === "statussel") {
    const statuses = await getOrgStatusesMax(supabase, req.organization_id);
    const idx = Number(extra);
    const newStatus = statuses[idx];
    if (!newStatus) return true;
    const { error: statusError } = await supabase.from("requests").update({ status: newStatus }).eq("id", req.id).eq("organization_id", req.organization_id);
    if (statusError) {
      await sendMessage(chatId, `⚠️ Статус «${newStatus}» не установлен: ${statusError.message}`, supabase);
      return true;
    }
    const finalText = `${baseText}\n\n📌 Статус изменён на «${newStatus}» — ${who}, ${now}`;
    if (messageId) { try { await deleteMessageMax(chatId, messageId, supabase); } catch (_) { /* ignore */ } }
    await sendMessage(chatId, finalText, supabase);
    return true;
  }

  if (prefix === "chgback") {
    if (messageId) await editMessage(chatId, messageId, baseText, deliveryStage1Keyboard(req.id), supabase);
    return true;
  }

  return false;
}



async function fetchChatTitle(chatId: string | number, supabase?: SupaClient): Promise<string | null> {
  try {
    const data = await maxFetch(`/chats/${chatId}`, undefined, supabase, { chatId: String(chatId) });
    return data?.title ?? null;
  } catch (_) {
    return null;
  }
}

// Auto-discover or update a group row by group_id
async function upsertDiscoveredGroup(
  supabase: SupaClient,
  chatId: string,
  groupName: string | null,
  chatType: string | null,
) {
  const { data: existing } = await supabase
    .from("max_groups")
    .select("id, group_name, chat_type")
    .eq("group_id", chatId)
    .maybeSingle();

  const nowIso = new Date().toISOString();

  if (!existing) {
    await supabase.from("max_groups").insert({
      group_id: chatId,
      group_name: groupName || `Группа ${chatId}`,
      chat_type: chatType,
      notification_type: "supply",
      is_active: true,
      is_discovered: true,
      last_message_at: nowIso,
      organization_id: null,
    });
    return;
  }

  const patch: Record<string, unknown> = { last_message_at: nowIso };
  if (groupName && groupName !== existing.group_name) patch.group_name = groupName;
  if (chatType && chatType !== existing.chat_type) patch.chat_type = chatType;
  await supabase.from("max_groups").update(patch).eq("id", existing.id);
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  console.log(`[max-webhook] ${req.method} ${url.pathname} from ${req.headers.get("user-agent") || "?"}`);

  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  // GET /ping — simple liveness probe
  if (req.method === "GET" && (url.pathname.endsWith("/ping") || url.pathname === "/max-webhook")) {
    return new Response("OK MAX WEBHOOK", {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "text/plain" },
    });
  }

  // Отладочная отправка по GET удалена: адрес публичный, а отправлять сообщения от имени бота
  // можно только из приложения после входа (max-direct-send).

  // MAX webhook verification challenge (some platforms expect echo of a token in GET)
  if (req.method === "GET") {
    const challenge = url.searchParams.get("challenge") || url.searchParams.get("hub.challenge");
    if (challenge) {
      console.log(`[max-webhook] challenge echo: ${challenge}`);
      return new Response(challenge, { status: 200, headers: { ...corsHeaders, "Content-Type": "text/plain" } });
    }
    return new Response("OK MAX WEBHOOK", {
      status: 200, headers: { ...corsHeaders, "Content-Type": "text/plain" },
    });
  }

  // Служебное действие: переподписать бота с закрытым ключом. Доступно только серверу и расписанию.
  if (url.searchParams.get("action") === "resubscribe") {
    if (!(await isSchedulerCall(req))) {
      return new Response(JSON.stringify({ error: "forbidden" }), {
        status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const result = await resubscribeWithSecret().catch((e) => ({ ok: false, error: String(e?.message || e).slice(0, 300) }));
    return new Response(JSON.stringify(result), {
      status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  if (WEBHOOK_SECRET.length < 5 || !verifiedMax(req.headers, WEBHOOK_SECRET)) {
    return new Response("Forbidden", { status: 403 });
  }
  try {
    const update = await req.json();


    await supabase.from("max_webhook_logs").insert({
      event_type: "incoming_raw",
      group_id: null, chat_id: null, group_name: null,
      payload: update,
    });

    const updates = Array.isArray(update?.updates) ? update.updates : [update];

    for (const u of updates) {
      const updateId = u?.update_id ?? u?.timestamp ?? Date.now();
      const type = u?.update_type || u?.type || "unknown";
      const msgPre = u?.message || {};
      const chatIdRaw =
        u?.chat_id ?? msgPre?.recipient?.chat_id ?? msgPre?.chat?.id ?? u?.chat?.id ?? "";
      const chatIdStr = chatIdRaw ? String(chatIdRaw) : "";
      const chatType: string =
        msgPre?.recipient?.chat_type ?? u?.chat_type ?? u?.chat?.type ?? "unknown";

      // ---- Inline-button callback ----
      const callbackPayload: string | undefined =
        u?.callback?.payload ?? u?.payload ?? u?.message_callback?.payload;
      if (typeof callbackPayload === "string" && (
        callbackPayload.startsWith("assign:") ||
        callbackPayload.startsWith("invroute:") ||
        callbackPayload.startsWith("invconfirm:") ||
        callbackPayload.startsWith("invcancel:") ||
        callbackPayload.startsWith("delivrcv:") ||
        callbackPayload.startsWith("delivok:") ||
        callbackPayload.startsWith("delivdisc:") ||
        callbackPayload.startsWith("discrtype:") ||
        callbackPayload.startsWith("chgstatus:") ||
        callbackPayload.startsWith("statussel:") ||
        callbackPayload.startsWith("chgback:") ||
        callbackPayload.startsWith("taskdone:")
      )) {
        const callbackId: string | undefined = u?.callback?.callback_id ?? u?.callback_id;
        const messageId: string | number | undefined =
          msgPre?.body?.mid ?? msgPre?.mid ?? u?.callback?.message?.body?.mid ?? u?.callback?.message?.mid;
        const cbUser = u?.callback?.user || u?.user || null;

        if (callbackPayload.startsWith("assign:")) {
          const [, reqId, execId] = callbackPayload.split(":");
          if (reqId && execId) {
            await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/assign-executor`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
              },
              body: JSON.stringify({
                request_id: reqId,
                executor_id: execId,
                source: "max",
                chat_id: chatIdStr,
                message_id: messageId ?? "",
                callback_id: callbackId,
                user: cbUser,
              }),
            }).catch((e) => console.error("assign-executor (max) failed:", e));
          }
        } else if (callbackPayload.startsWith("taskdone:")) {
          const taskId = callbackPayload.split(":")[1];
          let note = "Не удалось отметить задачу";
          const { data: group } = await supabase.from("max_groups")
            .select("organization_id").eq("group_id", chatIdStr)
            .eq("notification_type", "incoming").eq("is_active", true).maybeSingle();
          if (taskId && group?.organization_id) {
            const { data: task } = await supabase
              .from("planner_tasks")
              .select("id, title, status")
              .eq("id", taskId).eq("organization_id", group.organization_id)
              .maybeSingle();
            if (!task) {
              note = "Задача не найдена";
            } else if (task.status === "done") {
              note = `Уже выполнено: ${task.title}`;
            } else {
              const { error: updErr } = await supabase
                .from("planner_tasks")
                .update({ status: "done", completed_at: new Date().toISOString() })
                .eq("id", taskId).eq("organization_id", group.organization_id);
              note = updErr ? `Ошибка: ${updErr.message}` : `✅ Выполнено: ${task.title}`;
              if (!updErr && messageId) {
                await maxFetch(`/messages?message_id=${encodeURIComponent(String(messageId))}`, {
                  method: "PUT",
                  body: JSON.stringify({
                    text: `✅ Выполнено — ${task.title}`,
                    attachments: [],
                  }),
                }, supabase, { chatId: chatIdStr }).catch(() => {});
              }
            }
          }
          if (callbackId) {
            await maxFetch(`/answers/${encodeURIComponent(callbackId)}`, {
              method: "POST",
              body: JSON.stringify({ notification: note }),
            }, supabase, { chatId: chatIdStr }).catch(() => {});
          }
        } else if (
          callbackPayload.startsWith("invroute:") ||
          callbackPayload.startsWith("invconfirm:") ||
          callbackPayload.startsWith("invcancel:")
        ) {
          const parts = callbackPayload.split(":");
          const prefix = parts[0];
          const reqId = parts[1];
          const choice = parts[2] as "pay" | "to" | undefined;
          const action = prefix === "invroute" ? "select" : prefix === "invconfirm" ? "confirm" : "cancel";
          if (reqId) {
            await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/invoice-route`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
              },
              body: JSON.stringify({
                request_id: reqId,
                action,
                choice,
                source: "max",
                chat_id: chatIdStr,
                message_id: messageId ?? "",
                callback_id: callbackId,
                user: cbUser,
              }),
            }).catch((e) => console.error("invoice-route (max) failed:", e));
          }
        } else {
          // Delivery confirmation 2-stage flow + change status
          const cbMsgText: string =
            u?.callback?.message?.body?.text ?? u?.callback?.message?.text ?? msgPre?.body?.text ?? msgPre?.text ?? "";
          try {
            await handleDeliveryCallback(supabase, callbackPayload, chatIdStr, messageId, cbMsgText, cbUser);
          } catch (e: any) {
            console.error("handleDeliveryCallback (max) failed:", e?.message || e);
          }
        }
        continue;
      }

      let groupTitle: string | null = null;
      if (chatIdStr) groupTitle = await fetchChatTitle(chatIdStr, supabase);

      await supabase.from("max_webhook_logs").insert({
        event_type: type,
        group_id: chatIdStr || null,
        chat_id: chatIdStr || null,
        group_name: groupTitle,
        payload: u,
      });

      // Auto-discover / update the group row on any chat event
      if (chatIdStr) {
        await upsertDiscoveredGroup(supabase, chatIdStr, groupTitle, chatType);
      }


      // Deduplication
      const { data: existing } = await supabase
        .from("max_updates")
        .select("update_id")
        .eq("update_id", updateId)
        .maybeSingle();
      if (existing) continue;

      await supabase.from("max_updates").insert({
        update_id: updateId, chat_id: chatIdStr, payload: u,
      });

      if (type === "bot_added" || type === "chat_title_changed") {
        if (chatIdStr) {
          const title = groupTitle || `Чат ${chatIdStr}`;
          await sendMessage(
            chatIdStr,
            `Бот снабжения CRSS подключён к группе «${title}». ID группы: ${chatIdStr}\nГруппа уже появилась в настройках CRM — привяжите её к организации.`,
            supabase,
          );
        }
        continue;
      }

      const text: string = (msgPre?.body?.text || msgPre?.text || "").trim();
      if (!chatIdStr || !text) continue;

      if (text.startsWith("/start")) {
        await sendMessage(chatIdStr, "Бот снабжения активирован ✅", supabase);
        const title = groupTitle || `Чат ${chatIdStr}`;
        await sendMessage(chatIdStr, `ID этой группы: ${chatIdStr}\nНазвание: ${title}\nГруппа уже видна в настройках CRM CRSS.`, supabase);
      } else if (text.startsWith("/help")) {
        await sendMessage(
          chatIdStr,
          [
            "Команды бота снабжения CRSS:",
            "",
            "/start — активация бота",
            "/help — список команд",
            "/id — debug-информация о текущей группе",
            "",
            "Бот отправляет уведомления:",
            "• приход и перемещение груза",
            "• новые входящие заявки",
            "• счета на оплату",
            "• CRSS оповещения",
          ].join("\n"),
          supabase,
        );
      } else if (text.startsWith("/id")) {
        const title = groupTitle || "(не определено)";
        await sendMessage(
          chatIdStr,
          [
            "🪪 Debug-информация",
            "",
            `group_id: ${chatIdStr}`,
            `chat_id: ${chatIdStr}`,
            `Название: ${title}`,
            `Тип чата: ${chatType}`,
          ].join("\n"),
          supabase,
        );
      }
    }

    return new Response(JSON.stringify({ ok: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e: any) {
    console.error("max-webhook error:", e?.message || e);
    return new Response(JSON.stringify({ ok: false, error: e?.message }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
