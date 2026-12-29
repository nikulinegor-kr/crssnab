import { documentAiResponse } from "../_shared/documentAiResponse.ts";
import { materialUserClient } from "../_shared/materialStatementAuth.ts";
import { MaterialAccessError, materialErrorResponse, downloadMaterialPdf } from "../_shared/materialStatementAccess.ts";
import { requireAiOrganization, kpStoragePath } from "../_shared/aiOrganizationAccess.ts";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    if (req.method !== "POST") throw new MaterialAccessError(405, "Метод не поддерживается.");
    const { db, userId, url } = await materialUserClient(req);
    const { fileUrl, textContent, organizationId } = await req.json();
    await requireAiOrganization(db, userId, organizationId, "project.material_statements");
    if (textContent !== undefined && (typeof textContent !== "string" || textContent.length > 500000))
      throw new MaterialAccessError(413, "Таблица слишком большая.");

    if (!fileUrl && !textContent) {
      return new Response(
        JSON.stringify({ error: "fileUrl or textContent required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const lovableApiKey = Deno.env.get("LOVABLE_API_KEY");
    if (!lovableApiKey) {
      return new Response(
        JSON.stringify({ error: "LOVABLE_API_KEY not configured" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const prompt = `Ты эксперт по распознаванию коммерческих предложений (КП) от поставщиков строительных материалов.

Проанализируй этот документ и извлеки список товаров/материалов из коммерческого предложения.

Для каждого товара извлеки:
- "name" — наименование товара/материала (полное)
- "unit" — единица измерения (шт, м, кг, м2, м3, т и т.д.)
- "price" — цена за единицу (число)
- "supplier" — название поставщика/компании, если указано в документе (одно на весь КП)

ВАЖНО:
- Извлекай ВСЕ позиции из таблицы.
- Цены должны быть числами (не строками). Используй ТОЧКУ как разделитель десятичных.
- Если единица измерения не указана, ставь null.
- Если цена не указана для позиции, ставь null.
- Поле supplier одинаковое для всех позиций — название компании-поставщика из шапки КП.

Верни результат СТРОГО в формате JSON:
{
  "supplier": "ООО Название поставщика",
  "items": [
    {
      "name": "Наименование материала",
      "unit": "шт",
      "price": 1500.50
    }
  ]
}

Не добавляй никакого текста кроме JSON. Не оборачивай в markdown.`;

    let messages: any[];
    let dataUrl: string | undefined;

    if (textContent) {
      // Excel was parsed client-side, send as text
      messages = [
        {
          role: "user",
          content: `${prompt}\n\nСодержимое файла (таблица):\n\n${textContent}`,
        },
      ];
    } else {
      // PDF — download and send as image
      const path = kpStoragePath(fileUrl, url, organizationId);
      const bytes = await downloadMaterialPdf(db, path, 20 * 1024 * 1024);
      let binary = "";
      for (let i = 0; i < bytes.length; i += 16384) binary += String.fromCharCode(...bytes.subarray(i, i + 16384));
      const fileBase64 = btoa(binary);

      const mimeType = "application/pdf";
      dataUrl = `data:${mimeType};base64,${fileBase64}`;

      messages = [
        {
          role: "user",
          content: [
            { type: "text", text: prompt },
            {
              type: "image_url",
              image_url: { url: `data:${mimeType};base64,${fileBase64}` },
            },
          ],
        },
      ];
    }

    const aiResponse = await documentAiResponse({
      organizationId, userId, domain: "procurement",
      prompt: prompt + (textContent ? "\n" + textContent : ""), dataUrl, maxOutput: 16000,
    }, () => fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${lovableApiKey}`,
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages,
        temperature: 0.1,
        max_tokens: 32000,
      }),
    }));

    if (!aiResponse.ok) {
      console.error("AI API error:", aiResponse.status);
      return new Response(
        JSON.stringify({ error: "AI recognition failed", status: aiResponse.status }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const aiData = await aiResponse.json();
    if (aiData.choices?.[0]?.finish_reason === "length")
      throw new MaterialAccessError(422, "Ответ AI обрезан. Разделите документ на части.");
    let content = aiData.choices?.[0]?.message?.content || "{}";
    content = content.replace(/```json\s*/g, "").replace(/```\s*/g, "").trim();

    // Fix locale commas
    const fixLocaleCommas = (text: string): string => {
      return text.replace(/(:\s*-?)(\d+),(\d+)(\s*[,\}\]\s\n\r])/g, '$1$2.$3$4');
    };
    content = fixLocaleCommas(content);
    content = fixLocaleCommas(content);

    let parsed: any;
    try {
      parsed = JSON.parse(content);
    } catch {
      console.error("Failed to parse KP response");
      return new Response(
        JSON.stringify({ error: "Failed to parse AI response" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supplier = parsed.supplier || null;
    const items = Array.isArray(parsed.items) ? parsed.items.map((item: any) => ({
      name: String(item.name || "").trim(),
      unit: item.unit ? String(item.unit).trim() : null,
      price: typeof item.price === "number" ? item.price : null,
    })).filter((item: any) => item.name) : [];

    return new Response(
      JSON.stringify({ success: true, supplier, items }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    if (error instanceof MaterialAccessError) return materialErrorResponse(error, corsHeaders);
    console.error("Error:", error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : String(error) }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
