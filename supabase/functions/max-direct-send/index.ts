import { maxDocumentPath } from "../_shared/maxDocument.ts";
// Send a message DIRECTLY to MAX API, bypassing CRM logic.
// Tries the new envelope format first, then legacy fallbacks.
// Returns full debug payload for UI inspection.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const MAX_API = "https://platform-api.max.ru";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

async function delay(ms: number) { await new Promise((r) => setTimeout(r, ms)); }

async function sendMaxDocument(
  chatId: string,
  source: Blob,
  fileName: string,
  caption: string,
  token: string,
): Promise<{ ok: boolean; status: number; body: string }> {
  try {
    const uploadInitRes = await fetch(`${MAX_API}/uploads?type=file`, {
      method: "POST",
      headers: { Authorization: token },
    });
    const uploadInitBody = await uploadInitRes.text();
    if (!uploadInitRes.ok) return { ok: false, status: uploadInitRes.status, body: `uploads init failed: ${uploadInitBody.slice(0, 500)}` };
    const uploadInit = JSON.parse(uploadInitBody);
    const uploadUrl: string | undefined = uploadInit?.url;
    const initToken: string | undefined = uploadInit?.token ?? uploadInit?.file?.token ?? uploadInit?.payload?.token;
    if (!uploadUrl) return { ok: false, status: 0, body: `no upload url: ${uploadInitBody.slice(0, 300)}` };

    const fileBlob = source;
    const form = new FormData();
    form.append("data", fileBlob, fileName);
    const upRes = await fetch(uploadUrl, { method: "POST", headers: { Accept: "application/json; charset=utf-8" }, body: form });
    const upBody = await upRes.text();
    if (!upRes.ok) return { ok: false, status: upRes.status, body: `upload failed: ${upBody.slice(0, 500)}` };
    let fileToken: string | undefined = initToken;
    try {
      const upJson = JSON.parse(upBody);
      fileToken = fileToken ?? upJson?.token ?? upJson?.file?.token ?? upJson?.payload?.token;
    } catch { /* ignore */ }
    if (!fileToken) return { ok: false, status: 0, body: `no file token: ${upBody.slice(0, 300)}` };

    const retryDelays = [0, 2000, 4000, 7000];
    let lastStatus = 0, lastBody = "";
    for (const d of retryDelays) {
      if (d > 0) await delay(d);
      const msgRes = await fetch(`${MAX_API}/messages?chat_id=${encodeURIComponent(chatId)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: token },
        body: JSON.stringify({ text: caption, attachments: [{ type: "file", payload: { token: fileToken } }] }),
      });
      const msgBody = await msgRes.text();
      lastStatus = msgRes.status; lastBody = msgBody;
      let parsed: any = null;
      try { parsed = JSON.parse(msgBody); } catch { /* ignore */ }
      const code = parsed?.code ?? parsed?.error?.code ?? null;
      if (msgRes.ok && code !== "attachment.not.ready") return { ok: true, status: msgRes.status, body: msgBody.slice(0, 1000) };
      if (code !== "attachment.not.ready") return { ok: false, status: msgRes.status, body: msgBody.slice(0, 1000) };
    }
    return { ok: false, status: lastStatus, body: lastBody.slice(0, 1000) };
  } catch (e: any) {
    return { ok: false, status: 0, body: `EXCEPTION: ${e?.message || e}` };
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const userToken = authHeader.replace("Bearer ", "");
    const { data: claims, error: authErr } = await supabase.auth.getClaims(userToken);
    if (authErr || !claims?.claims) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { chat_id, text, organization_id, mode, buttons, request_id, document_url, file_name, document_only, action, file_base64 } = await req.json();
    if (action === "send_zrs_document") {
      const reply = (body: object, status = 200) => new Response(JSON.stringify(body), {
        status, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
      if (typeof organization_id !== "string" || typeof file_base64 !== "string"
          || file_base64.length > 20 * 1024 * 1024 || !file_base64.startsWith("JVBERi0")) {
        return reply({ ok: false, error: "Нужен PDF-файл до 15 МБ и организация" }, 400);
      }

      const admin = createClient(
        Deno.env.get("SUPABASE_URL")!,
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      );
      const { data: allowed, error: accessError } = await admin.rpc("user_can_edit_requests", {
        _user_id: claims.claims.sub, _org_id: organization_id,
      });
      if (accessError) throw accessError;
      if (!allowed) return reply({ ok: false, error: "Нет доступа к отправке счетов организации" }, 403);

      const { data: groups, error: routeError } = await admin
        .from("max_groups")
        .select("group_id")
        .eq("organization_id", organization_id)
        .eq("is_active", true)
        .in("group_name", ["Поставка ТМЦ", "СахаРесурс | Поставка ТМЦ", "Макс СахаРесурс | Поставка ТМЦ"]);
      if (routeError) throw routeError;
      const chatIds = [...new Set((groups ?? []).map(group => String(group.group_id)))];
      if (chatIds.length !== 1) {
        return reply({ ok: false, error: "В настройках MAX должна быть одна активная группа «Поставка ТМЦ»" });
      }

      const token = Deno.env.get("MAX_BOT_TOKEN");
      if (!token) return reply({ ok: false, error: "Бот MAX не настроен" }, 500);
      let bytes: Uint8Array<ArrayBuffer>;
      try {
        bytes = Uint8Array.from(atob(file_base64), char => char.charCodeAt(0));
      } catch {
        return reply({ ok: false, error: "Не удалось прочитать PDF" }, 400);
      }
      const filename = typeof file_name === "string" ? file_name.trim().slice(0, 120) : "";
      const caption = typeof text === "string" ? text.trim().slice(0, 2000) : "Счёт с ЗРС";
      const result = await sendMaxDocument(
        chatIds[0], new Blob([bytes], { type: "application/pdf" }), filename || "Счёт с ЗРС.pdf", caption, token,
      );
      return reply({ ok: result.ok, delivered: result.ok, error: result.ok ? undefined : `MAX не принял PDF (код ${result.status})` });
    }

    if (!chat_id) {
      return new Response(JSON.stringify({ error: "chat_id is required" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const forbidden = () => new Response(JSON.stringify({error:"Доступ к отправке запрещён"}), {
      status:403, headers:{...corsHeaders,"Content-Type":"application/json"},
    });
    if (!organization_id || typeof organization_id !== "string") return forbidden();
    if (buttons != null && (!request_id || !Array.isArray(buttons) ||
        buttons.some((b: any) => ![`delivrcv:${request_id}`, `chgstatus:${request_id}`].includes(b?.payload)))) {
      return forbidden();
    }
    const { data: allowed, error: accessError } = await supabase.rpc(
      request_id ? "user_can_edit_requests" : "user_is_org_admin",
      { _user_id: claims.claims.sub, _org_id: organization_id },
    );
    if (accessError || allowed !== true) return forbidden();
    const { data: routes, error: routeError } = await supabase.from("max_groups")
      .select("group_id").eq("organization_id", organization_id)
      .eq("group_id", String(chat_id)).eq("is_active", true).limit(1);
    if (routeError || !routes?.length) return forbidden();
    const { data: ownedRequest, error: requestError } = request_id ? await supabase
      .from("requests").select("id,request_number,description,status,document_url,document_urls")
      .eq("id",request_id).eq("organization_id",organization_id).maybeSingle()
      : {data:null,error:null};
    if (requestError || (request_id && !ownedRequest)) return forbidden();
    const attachedUrls = [...new Set<string>([
      ...(Array.isArray(ownedRequest?.document_urls) ? ownedRequest.document_urls : []),
      ...(ownedRequest?.document_url ? [ownedRequest.document_url] : []),
    ])];
    const download = async (url:string) => {
      if (!ownedRequest || !attachedUrls.includes(url)) return null;
      const path = maxDocumentPath(url, Deno.env.get("SUPABASE_URL")!, ownedRequest.id, ownedRequest.request_number);
      if (!path) return null;
      const {data,error} = await supabase.storage.from("request-documents").download(path);
      return error || !data ? null : {blob:data,name:path.split("/").pop()!};
    };

    // Build attachments (inline_keyboard) if buttons provided
    // buttons: [{ text: string, payload: string }, ...] => 1 button per row
    let attachments: any[] | undefined;
    if (Array.isArray(buttons) && buttons.length > 0) {
      const rows = buttons
        .filter((b: any) => b && typeof b.text === "string" && typeof b.payload === "string")
        .map((b: any) => [{ type: "callback", text: String(b.text).slice(0, 30), payload: String(b.payload) }]);
      if (rows.length > 0) {
        attachments = [{ type: "inline_keyboard", payload: { buttons: rows } }];
      }
    }

    const botToken = Deno.env.get("MAX_BOT_TOKEN");
    if (!botToken) {
      return new Response(JSON.stringify({ error: "MAX_BOT_TOKEN is not configured" }), {
        status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const chatIdStr = String(chat_id);
    const messageText = text || "🔧 Direct MAX API test from CRSS CRM";

    const attempts: any[] = [];

    // Explicit invoice action: send only the selected file already attached to a request
    // visible to the authenticated user. Existing text/auto flows stay unchanged.
    if (document_only) {
      if (!request_id || !organization_id || !document_url) {
        return new Response(JSON.stringify({ ok: false, error: "request_id, organization_id and document_url are required" }), {
          status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (typeof document_url !== "string" || !(document_url.startsWith("http://") || document_url.startsWith("https://"))) {
        return new Response(JSON.stringify({ ok: false, error: "document_url must be an HTTP(S) URL" }), {
          status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const file = await download(document_url);
      if (!ownedRequest || !file) return forbidden();
      const finalFileName = typeof file_name === "string" && file_name.trim() ? file_name.trim() : file.name;
      const caption = `📄 ${String(ownedRequest.description || "Счёт").slice(0, 100)}`.trim();
      const docRes = await sendMaxDocument(chatIdStr, file.blob, finalFileName, caption, botToken);
      const attempt = {
        mode: "document",
        endpoint: "uploads+messages",
        request_payload: { request_id, organization_id, file_name: finalFileName },
        delivered: docRes.ok,
        http_status: docRes.status,
        response_body: docRes.body,
        duration_ms: 0,
      };
      return finish(attempt, [attempt], chatIdStr, ownedRequest.organization_id, caption);
    }

    const doFetch = async (
      label: string,
      url: string,
      payload: any,
      authMode: "bearer" | "query",
    ) => {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      let finalUrl = url;
      if (authMode === "bearer") headers["Authorization"] = botToken;
      else finalUrl += (url.includes("?") ? "&" : "?") + "access_token=" + botToken;

      const startedAt = Date.now();
      let status = 0, body = "";
      try {
        const res = await fetch(finalUrl, {
          method: "POST",
          headers,
          body: JSON.stringify(payload),
        });
        status = res.status;
        body = await res.text();
      } catch (e: any) {
        body = `FETCH_ERROR: ${e?.message || e}`;
      }
      const a = {
        mode: label,
        endpoint: finalUrl.replace(botToken, "***"),
        request_headers: { ...headers, Authorization: authMode === "bearer" ? "***" : "(none)" },
        request_payload: payload,
        http_status: status,
        response_body: body.slice(0, 2000),
        delivered: status >= 200 && status < 300,
        duration_ms: Date.now() - startedAt,
      };
      attempts.push(a);
      console.log(`max-direct-send [${label}] chat=${chatIdStr} -> ${status} ${body.slice(0, 200)}`);
      return a;
    };

    // Pick attempts based on requested mode (default: try all)
    const wantedMode = (mode as string) || "auto";

    if (wantedMode === "envelope" || wantedMode === "auto") {
      const msg: any = { text: messageText };
      if (attachments) msg.attachments = attachments;
      const r = await doFetch(
        "envelope+bearer",
        `${MAX_API}/messages`,
        { recipient: { chat_id: chatIdStr, chat_type: "chat" }, message: msg },
        "bearer",
      );
      if (r.delivered && wantedMode === "auto") {
        return finish(r, attempts, chatIdStr, organization_id, messageText);
      }
    }

    if (wantedMode === "legacy" || wantedMode === "auto") {
      const payload: any = { text: messageText };
      if (attachments) payload.attachments = attachments;
      const r = await doFetch(
        "legacy+bearer",
        `${MAX_API}/messages?chat_id=${encodeURIComponent(chatIdStr)}`,
        payload,
        "bearer",
      );
      if (r.delivered && wantedMode === "auto") {
        return finish(r, attempts, chatIdStr, organization_id, messageText);
      }
    }

    if (wantedMode === "query" || wantedMode === "auto") {
      const payload: any = { text: messageText };
      if (attachments) payload.attachments = attachments;
      const r = await doFetch(
        "legacy+query",
        `${MAX_API}/messages?chat_id=${encodeURIComponent(chatIdStr)}`,
        payload,
        "query",
      );
      if (r.delivered && wantedMode === "auto") {
        return finish(r, attempts, chatIdStr, organization_id, messageText);
      }
    }

    const last = attempts[attempts.length - 1];

    // After a successful text send, also push attached documents (PDF etc.) to the same chat.
    if (last?.delivered && ownedRequest) {
      try {
        const status = String(ownedRequest.status ?? "").toLowerCase();
        const isInvoiceStatus = status === "счёт в бухгалтерии" || status === "счет в бухгалтерии";
        const docUrls = ownedRequest.document_urls?.length ? ownedRequest.document_urls : attachedUrls;
        for (const docUrl of isInvoiceStatus ? docUrls : []) {
          const file = await download(docUrl);
          if (!file) {
            attempts.push({mode:"document", delivered:false, http_status:403});
            continue;
          }
          const fileName = file_name || file.name;
          const caption = `📄 ${String(ownedRequest.description ?? "").slice(0, 100)}`.trim();
          const docRes = await sendMaxDocument(chatIdStr, file.blob, fileName, caption, botToken);
          attempts.push({ mode: "document", endpoint: "uploads+messages", delivered: docRes.ok, http_status: docRes.status, response_body: docRes.body });
          console.log(`max-direct-send [document] chat=${chatIdStr} file=${fileName} -> ${docRes.status} ok=${docRes.ok}`);
        }
      } catch (e: any) {
        console.error("max-direct-send document send error:", e?.message || e);
      }
    }

    return finish(last, attempts, chatIdStr, organization_id, messageText);
  } catch (e: any) {
    console.error("max-direct-send error:", e?.message || e);
    return new Response(JSON.stringify({ ok: false, error: e?.message }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  async function finish(last: any, attempts: any[], chatId: string, orgId: string | undefined, text: string) {
    try {
      const admin = createClient(
        Deno.env.get("SUPABASE_URL")!,
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      );
      await admin.from("max_webhook_logs").insert({
        event_type: last.delivered ? "direct_send_ok" : "direct_send_error",
        group_id: chatId, chat_id: chatId, group_name: null,
        payload: {
          source: "max-direct-send",
          organization_id: orgId,
          text: text.slice(0, 500),
          attempts,
        },
      });
      if (orgId) {
        await admin.from("max_groups")
          .update({ last_api_status: last.http_status, last_api_at: new Date().toISOString() })
          .eq("group_id", chatId).eq("organization_id", orgId);
      }
    } catch (e) {
      console.error("max-direct-send log error:", e);
    }
    return new Response(JSON.stringify({
      ok: last.delivered,
      delivered: last.delivered,
      status: last.http_status,
      mode_used: last.mode,
      endpoint: last.endpoint,
      payload: last.request_payload,
      response: last.response_body,
      attempts,
    }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
