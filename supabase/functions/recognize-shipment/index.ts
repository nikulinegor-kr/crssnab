import { materialUserClient } from "../_shared/materialStatementAuth.ts";
import { generalAiOrganization } from "../_shared/generalAiAccess.ts";
import { invoiceInput } from "../_shared/invoiceInput.ts";
import { documentAiResponse } from "../_shared/documentAiResponse.ts";
import { MaterialAccessError, materialErrorResponse } from "../_shared/materialStatementAccess.ts";
import "https://deno.land/x/xhr@0.1.0/mod.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY")!;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    if (req.method !== "POST") throw new MaterialAccessError(405, "Метод не поддерживается.");
    const { db, userId } = await materialUserClient(req);
    const body = await req.json().catch(() => null);
    const organizationId = await generalAiOrganization(db, userId, body?.organizationId, "crm.requests");
    const { file, fileType } = body;
    invoiceInput({ file });
    if (!file) {
      return new Response(JSON.stringify({ error: "No file provided" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const isPdf = (fileType || "").includes("pdf") || file.startsWith("data:application/pdf");
    const userContent: any[] = [
      {
        type: "text",
        text: "Извлеки данные о перевозке из этого документа (ТТН, накладная, транспортная накладная и т.п.).",
      },
    ];
    if (isPdf) {
      userContent.push({ type: "file", file: { filename: "doc.pdf", file_data: file } });
    } else {
      userContent.push({ type: "image_url", image_url: { url: file } });
    }

    const messages: any[] = [
      {
        role: "system",
        content: `Ты парсер транспортных документов (ТТН, накладных, транспортных накладных).
Извлеки данные о перевозке и материалах. Верни ТОЛЬКО JSON строго в формате:
{
  "transport_company": "Название транспортной компании",
  "vehicle_number": "Госномер тягача/автомобиля (напр. А123БВ77)",
  "trailer_number": "Госномер прицепа если есть",
  "driver_name": "ФИО водителя",
  "driver_phone": "Телефон водителя",
  "waybill_number": "Номер ТТН/накладной",
  "sltk_tracking_code": "Только код отслеживания СЛТК из нижней таблицы",
  "load_date": "YYYY-MM-DD или пусто",
  "planned_arrival_date": "YYYY-MM-DD или пусто",
  "items": [
    { "material_name": "Название материала", "quantity": число, "unit": "шт/кг/м/т" }
  ]
}
Правила:
- Для документов СЛТК (SLTK) указывай transport_company «СЛТК», даже когда документ озаглавлен «Счёт на оплату». Найди нижнюю таблицу маршрута и колонку «№ ГН / Код отслеживания». Если в ячейке две строки, верхняя — № ГН, нижняя — код отслеживания. Скопируй нижнюю строку целиком в sltk_tracking_code, с буквами и ведущими нулями (например, НСБ0170417). Если код не виден, оставь это поле пустым. Номер счёта и № ГН никогда не являются кодом отслеживания СЛТК.
- Если поля нет — верни пустую строку "" (для items — пустой массив [])
- Даты только в формате YYYY-MM-DD
- quantity — число (без кавычек), unit — краткая единица
- Никакого markdown, только чистый JSON`,
      },
      { role: "user", content: userContent },
    ];

    const response = await documentAiResponse({
      organizationId, userId, domain: "logistics", prompt: String(messages[0].content) + "\n" +
      (Array.isArray(messages[1].content) ? messages[1].content[0].text : ""),
      dataUrl: file, maxOutput: 4000,
    }, () => fetch(
      "https://ai.gateway.lovable.dev/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${LOVABLE_API_KEY}`,
        },
        body: JSON.stringify({
          model: "google/gemini-2.5-flash",
          messages,
          temperature: 0.1,
        }),
      },
    ));

    if (!response.ok) {
      throw new Error(`AI API error: ${response.status}`);
    }
    const result = await response.json();
    if (result.choices?.[0]?.finish_reason === "length")
      throw new MaterialAccessError(422, "Ответ AI обрезан. Разделите документ на части.");
    const content = result.choices?.[0]?.message?.content || "";
    let parsed;
    try {
      const m = content.match(/\{[\s\S]*\}/);
      parsed = m ? JSON.parse(m[0]) : {};
    } catch {
      parsed = {};
    }

    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const { sltk_tracking_code, ...shipment } = parsed;
      const trackingCode = typeof sltk_tracking_code === "string" ? sltk_tracking_code.trim() : "";
      if (/слтк|sltk/i.test(String(shipment.transport_company ?? ""))) {
        shipment.waybill_number = trackingCode;
      }
      parsed = shipment;
    }

    return new Response(JSON.stringify(parsed), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error: any) {
    if (error instanceof MaterialAccessError) return materialErrorResponse(error, corsHeaders);
    console.error("recognize-shipment error:", error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
