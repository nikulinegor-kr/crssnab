import { createClient } from "npm:@supabase/supabase-js@2";
import { intelligenceClaude, IntelligenceGatewayError } from "../_shared/intelligenceGateway.ts";
import { intelligenceProviders } from "../_shared/intelligenceProviders.ts";
import { materialUserClient } from "../_shared/materialStatementAuth.ts";
import { requireAiOrganization } from "../_shared/aiOrganizationAccess.ts";
import { materialErrorResponse } from "../_shared/materialStatementAccess.ts";
// Planner daily brief — short AI plan of the day
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST")
    return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  if (!LOVABLE_API_KEY && Deno.env.get("CRSS_INTELLIGENCE_GATEWAY_ENABLED") !== "true")
    return new Response(JSON.stringify({ error: "LOVABLE_API_KEY not configured" }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  let body: { snapshot?: unknown; organization_id?: string };
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
  let userId: string;
  try {
    const auth = await materialUserClient(req);
    userId = auth.userId;
    const db = auth.db;
    await requireAiOrganization(db, userId, body.organization_id, "planner.access");
  } catch (error) { return materialErrorResponse(error, corsHeaders); }
  if (JSON.stringify(body.snapshot ?? null).length > 100000)
    return new Response(JSON.stringify({ error: "Снимок слишком большой" }), { status: 413, headers: corsHeaders });
  if (!body.snapshot)
    return new Response(JSON.stringify({ error: "snapshot required" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  const prompt = `Ты — ассистент Planner CRM «Снабжение». На основании снимка дня сформируй для сотрудника короткий план работы на сегодня.

Снимок дня (JSON):
\`\`\`json
${JSON.stringify(body.snapshot, null, 2)}
\`\`\`

Требования:
- 5–10 строк, без воды.
- Маркированный список, каждый пункт — конкретное действие с цифрами из данных.
- Сначала срочное (аварии, просрочки), потом счета, потом нагрузка по сотрудникам.
- Если показатель 0 — не упоминай.
- В конце 1 короткая фраза-рекомендация.
- Только русский язык, Markdown.`;

  if (JSON.stringify(body.snapshot ?? {}).length > 60000)
    return new Response(JSON.stringify({ error: "Снимок слишком большой." }), { status: 413, headers: corsHeaders });
  if (Deno.env.get("CRSS_INTELLIGENCE_GATEWAY_ENABLED") === "true") {
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!key) return new Response(JSON.stringify({ error: "Шлюз AI недоступен." }), { status: 503, headers: corsHeaders });
    try {
      const result = await intelligenceClaude({
        ledger: createClient(Deno.env.get("SUPABASE_URL") ?? "", key), organizationId: body.organization_id!, userId, profile: "fast", domain: "executive",
        providers: intelligenceProviders(name => Deno.env.get(name)),
        body: { system: "Ты — деловой ассистент. Пиши кратко, по делу, в Markdown.", messages: [{ role: "user", content: prompt }] },
      });
      const content = result.content?.filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n") ?? "";
      return Response.json({ content }, { headers: corsHeaders });
    } catch (error) {
      return Response.json({ error: error instanceof IntelligenceGatewayError ? error.message : "Шлюз AI недоступен." },
        { status: error instanceof IntelligenceGatewayError ? error.status : 503, headers: corsHeaders });
    }
  }
  const aiRes = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Lovable-API-Key": LOVABLE_API_KEY },
    body: JSON.stringify({
      model: "google/gemini-3-flash-preview",
      messages: [
        { role: "system", content: "Ты — деловой ассистент. Пиши кратко, по делу, в Markdown." },
        { role: "user", content: prompt },
      ],
    }),
  });

  if (!aiRes.ok) {
    const txt = await aiRes.text();
    const code = aiRes.status === 402 ? 402 : aiRes.status === 429 ? 429 : 500;
    return new Response(JSON.stringify({ error: `AI ${aiRes.status}: ${txt}` }), { status: code, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
  const aiJson = await aiRes.json();
  const content: string = aiJson.choices?.[0]?.message?.content ?? "";
  return new Response(JSON.stringify({ content }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
});
