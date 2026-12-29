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
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Auth check
    if (req.method !== "POST") throw new MaterialAccessError(405, "Метод не поддерживается.");
    const { db, userId } = await materialUserClient(req);
    const body = await req.json().catch(() => null);
    const organizationId = await generalAiOrganization(db, userId, body?.organizationId, "erp.suppliers");
    const { file, fileName, fileType } = body;
    invoiceInput({ file });
    if (!file) {
      return new Response(JSON.stringify({ error: "No file provided" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const messages: any[] = [
      {
        role: "system",
        content: `You are an invoice/document parser specializing in extracting supplier (vendor) details from Russian invoices (счета), commercial proposals (КП), and other financial documents.

Extract the SUPPLIER's (not buyer's) details from the document. The supplier is typically the organization issuing the invoice.

Return ONLY a JSON object with this exact structure:
{
  "supplier": {
    "name": "Full organization name including legal form (ООО, АО, ИП, etc.)",
    "inn": "INN number (10 or 12 digits)",
    "kpp": "KPP number (9 digits, empty for ИП)",
    "ogrn": "OGRN number (13 or 15 digits)",
    "bank_name": "Bank name",
    "bank_account": "Settlement account (расчетный счет, 20 digits)",
    "bik": "BIK number (9 digits)",
    "address": "Legal address",
    "phone": "Phone number if present",
    "email": "Email if present",
    "contact_person": "Contact person / director name if present"
  },
  "confidence": "high" | "medium" | "low"
}

Rules:
- Extract the SUPPLIER (поставщик / продавец / исполнитель), NOT the buyer (покупатель / заказчик)
- If a field is not found, use empty string ""
- Do NOT include markdown, code fences, or extra text
- Return ONLY the JSON object`,
      },
      {
        role: "user",
        content: [
          {
            type: "text",
            text: "Extract the supplier/vendor details from this invoice document:",
          },
          { type: "image_url", image_url: { url: file } },
        ],
      },
    ];

    const response = await documentAiResponse({
      organizationId, userId, domain: "procurement", prompt: String(messages[0].content) + "\n" +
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
      }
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
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : { supplier: {}, confidence: "low" };
    } catch {
      parsed = { supplier: {}, confidence: "low" };
    }

    return new Response(JSON.stringify(parsed), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error: any) {
    if (error instanceof MaterialAccessError) return materialErrorResponse(error, corsHeaders);
    console.error("Error in extract-supplier:", error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
