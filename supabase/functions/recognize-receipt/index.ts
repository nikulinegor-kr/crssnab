import { documentAiResponse } from "../_shared/documentAiResponse.ts";
import { materialUserClient } from "../_shared/materialStatementAuth.ts";
import { requireAiOrganization, receiptStoragePath } from "../_shared/aiOrganizationAccess.ts";
import { MaterialAccessError, materialErrorResponse } from "../_shared/materialStatementAccess.ts";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const CATEGORY_RULES: Array<{ category: string; keywords: string[] }> = [
  { category: "ГСМ", keywords: ["азс", "бензин", "газпром", "лукойл", "роснефть", "топливо", "дизель", "газ", "нефтепродукт", "заправк", "shell", "bp ", "татнефть", "сургутнефтегаз"] },
  { category: "Интернет", keywords: ["интернет", "провайдер", "связь", "телеком", "мтс", "билайн", "мегафон", "ростелеком", "теле2", "yota", "wifi", "wi-fi"] },
  { category: "Доставка", keywords: ["доставка", "курьер", "транспорт", "грузоперевозк", "cdek", "сдэк", "почта", "boxberry", "dpd", "pony express", "деловые линии", "пэк"] },
];

function classifyReceipt(text: string): string {
  const lower = text.toLowerCase();
  for (const rule of CATEGORY_RULES) {
    for (const kw of rule.keywords) {
      if (lower.includes(kw)) return rule.category;
    }
  }
  return "Прочее";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    if (req.method !== "POST") throw new MaterialAccessError(405, "Метод не поддерживается.");
    const { db, userId, url } = await materialUserClient(req);
    const { fileUrl, fileName, fileType, organizationId } = await req.json();
    await requireAiOrganization(db, userId, organizationId, "analytics.reports");

    if (!fileUrl) {
      return new Response(JSON.stringify({ error: "fileUrl is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const lovableApiKey = Deno.env.get("LOVABLE_API_KEY");
    if (!lovableApiKey) {
      return new Response(JSON.stringify({ error: "AI not configured" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const path = receiptStoragePath(fileUrl, url, organizationId);
    const { data: file, error } = await db.storage.from("request-documents").download(path);
    if (error || !file) throw new MaterialAccessError(404, "Квитанция недоступна.");
    if (file.size > 20 * 1024 * 1024) throw new MaterialAccessError(413, "Файл слишком большой.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const pdf = bytes[0] === 37 && bytes[1] === 80 && bytes[2] === 68 && bytes[3] === 70;
    const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
    const png = bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71;
    if (!pdf && !jpeg && !png) throw new MaterialAccessError(422, "Формат квитанции не поддерживается.");
    let binary = "";
    for (let i = 0; i < bytes.length; i += 16384) binary += String.fromCharCode(...bytes.subarray(i, i + 16384));
    const base64 = btoa(binary);
    const isPdf = pdf;
    const mimeType = pdf ? "application/pdf" : png ? "image/png" : "image/jpeg";

    const prompt = `Это фото/скан чека или квитанции. Извлеки:
1. Общую сумму (итого к оплате)
2. Дату чека
3. Название магазина/организации

Ответь СТРОГО в JSON формате:
{"amount": 1234.56, "date": "2026-01-15", "name": "АЗС Лукойл №123"}

Если не можешь определить поле, поставь null.
Сумму указывай числом без валюты. Дату в формате YYYY-MM-DD.
Не добавляй текст кроме JSON.`;

    const aiResponse = await documentAiResponse({
      organizationId, userId, domain: "finance", prompt,
      dataUrl: `data:${mimeType};base64,${base64}`, maxOutput: 500,
    }, () => fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${lovableApiKey}`,
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: prompt },
              { type: "image_url", image_url: { url: `data:${mimeType};base64,${base64}` } },
            ],
          },
        ],
        temperature: 0.1,
        max_tokens: 500,
      }),
    }));

    if (!aiResponse.ok) {
      console.error(`AI error: ${aiResponse.status}`);
      return new Response(JSON.stringify({ error: "AI recognition failed" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const aiData = await aiResponse.json();
    let content = aiData.choices?.[0]?.message?.content || "{}";
    content = content.replace(/```json\s*/g, "").replace(/```\s*/g, "").trim();

    let result = { amount: null as number | null, date: null as string | null, name: null as string | null };
    try {
      result = JSON.parse(content);
    } catch {
      console.error("Failed to parse AI response:", content);
    }

    // Classify based on name
    const category = classifyReceipt(result.name || fileName || "");

    return new Response(
      JSON.stringify({
        success: true,
        amount: result.amount,
        date: result.date,
        name: result.name,
        category,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    if (error instanceof MaterialAccessError) return materialErrorResponse(error, corsHeaders);
    console.error("recognize-receipt error:", error);
    return new Response(
      JSON.stringify({ error: (error as Error).message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
