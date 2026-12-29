import { parsePublicHttpUrl } from "../_shared/publicUrl.ts";
import { legacyAiGateway } from "../_shared/legacyAiGateway.ts";
import { supplierUrl, supplierHosts } from "../_shared/supplierUrl.ts";
import { materialUserClient } from "../_shared/materialStatementAuth.ts";
import { generalAiOrganization } from "../_shared/generalAiAccess.ts";
import { MaterialAccessError, materialErrorResponse } from "../_shared/materialStatementAccess.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY")!;

function stripHtml(html: string): string {
  // Drop script/style blocks
  let s = html.replace(/<script[\s\S]*?<\/script>/gi, " ")
              .replace(/<style[\s\S]*?<\/style>/gi, " ")
              .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ");
  // Convert breaks
  s = s.replace(/<\/(p|div|li|tr|br|h[1-6])>/gi, "\n");
  // Strip tags
  s = s.replace(/<[^>]+>/g, " ");
  // Decode common entities
  s = s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
  // Collapse whitespace
  s = s.replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
  return s.slice(0, 18000);
}

async function fetchSiteText(raw: string) {
  const normalizedUrl = supplierUrl(raw, supplierHosts());
  if (!normalizedUrl || !parsePublicHttpUrl(normalizedUrl)) throw new MaterialAccessError(422, "Домен сайта не разрешён в настройках сервера.");
  const response = await fetch(`https://r.jina.ai/${normalizedUrl}`, {
    headers: { Accept: "text/plain, text/markdown;q=0.9" },
    redirect: "error", signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new MaterialAccessError(502, "Не удалось прочитать сайт поставщика.");
  const pageText = (await response.text()).slice(0, 18000);
  return { pageText, normalizedUrl, fetched: true };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    if (req.method !== "POST") throw new MaterialAccessError(405, "Метод не поддерживается.");
    const { db, userId } = await materialUserClient(req);
    const { url, organizationId: requestedOrg } = await req.json();
    const organizationId = await generalAiOrganization(db, userId, requestedOrg, "project.material_statements");
    if (!url || typeof url !== "string") {
      return new Response(JSON.stringify({ error: "url is required" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { pageText, normalizedUrl, fetched } = await fetchSiteText(url);
    if (!normalizedUrl) {
      return new Response(JSON.stringify({ error: "Некорректный адрес сайта" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const prompt = pageText
      ? `Извлеки данные о компании-поставщике из текста сайта. URL: ${normalizedUrl}\n\nТЕКСТ САЙТА:\n${pageText}`
      : `Не удалось получить страницу. URL: ${normalizedUrl}. Верни пустые поля, кроме website_url.`;

    const aiInit: RequestInit = {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "openai/gpt-5",
        messages: [
          {
            role: "system",
            content: "Ты извлекаешь контактные данные организации-поставщика с её сайта. Верни результат только через tool call. Если данных нет — пустые строки. Телефон в формате +7XXXXXXXXXX (если несколько — первый основной). Email в нижнем регистре. Адрес — полный почтовый адрес. Регион — субъект РФ или город. Условия оплаты — кратко (например, 'Предоплата 100%', 'Отсрочка 30 дней', 'По договору').",
          },
          { role: "user", content: prompt },
        ],
        tools: [{
          type: "function",
          function: {
            name: "supplier_info",
            description: "Контактные данные поставщика",
            parameters: {
              type: "object",
              properties: {
                supplier_name: { type: "string", description: "Полное название организации с ОПФ (ООО, АО, ИП и т.п.)" },
                contact_person: { type: "string", description: "ФИО или должность контактного лица" },
                phone: { type: "string", description: "Основной телефон" },
                email: { type: "string", description: "Основной email" },
                address: { type: "string", description: "Полный почтовый адрес офиса/склада" },
                region: { type: "string", description: "Регион поставки (субъект РФ или город)" },
                payment_terms: { type: "string", description: "Условия оплаты, если указаны на сайте" },
              },
              required: ["supplier_name", "contact_person", "phone", "email", "address", "region", "payment_terms"],
              additionalProperties: false,
            },
          },
        }],
        tool_choice: { type: "function", function: { name: "supplier_info" } },
      }),
    };
    const aiResp = await legacyAiGateway({ organizationId, userId, domain: "procurement" }, aiInit, () => fetch("https://ai.gateway.lovable.dev/v1/chat/completions", aiInit));

    if (!aiResp.ok) {
      const t = await aiResp.text();
      console.error("AI error", aiResp.status);
      if (aiResp.status === 429) {
        return new Response(JSON.stringify({ error: "Превышен лимит запросов, попробуйте позже" }), {
          status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (aiResp.status === 402) {
        return new Response(JSON.stringify({ error: "Закончились кредиты Lovable AI" }), {
          status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ error: "AI gateway error" }), {
        status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const data = await aiResp.json();
    const args = data.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments;
    let parsed: any = {};
    try { parsed = JSON.parse(args || "{}"); } catch {}

    const result = {
      supplier_name: (parsed.supplier_name || "").trim(),
      contact_person: (parsed.contact_person || "").trim(),
      phone: (parsed.phone || "").trim(),
      email: (parsed.email || "").trim().toLowerCase(),
      address: (parsed.address || "").trim(),
      region: (parsed.region || "").trim(),
      payment_terms: (parsed.payment_terms || "").trim(),
      website_url: normalizedUrl,
      fetched,
    };
    const hasAnyData = !!(result.supplier_name || result.phone || result.email || result.address);
    const success = fetched && hasAnyData;

    return new Response(JSON.stringify({ ...result, success }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e: any) {
    console.error("extract-supplier-from-url error", e);
    return new Response(JSON.stringify({ error: e?.message || "Unknown error" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
