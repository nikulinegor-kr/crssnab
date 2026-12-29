import { createClient } from "npm:@supabase/supabase-js@2";
import { generalAiOrganization } from "../_shared/generalAiAccess.ts";
import { intelligenceClaude, IntelligenceGatewayError, intelligenceProfile } from "../_shared/intelligenceGateway.ts";
import { intelligenceProviders } from "../_shared/intelligenceProviders.ts";
import { routeIntelligence } from "../_shared/intelligenceRouting.ts";
import { materialUserClient } from "../_shared/materialStatementAuth.ts";
import { MaterialAccessError, materialErrorResponse } from "../_shared/materialStatementAccess.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    if (req.method !== "POST") throw new MaterialAccessError(405, "Метод не поддерживается.");
    const { db, userId, url } = await materialUserClient(req);
    const { messages, organizationId } = await req.json();
    const org = await generalAiOrganization(db, userId, organizationId);
    if (!Array.isArray(messages) || !messages.length || messages.length > 30 ||
        messages.some((m: any) => !m || !["user", "assistant"].includes(m.role) || typeof m.content !== "string" || m.content.length > 10000))
      throw new MaterialAccessError(400, "Некорректный диалог.");
    const safeMessages = messages.map(({ role, content }: { role: string; content: string }) => ({ role, content }));
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    
    if (!LOVABLE_API_KEY && Deno.env.get("CRSS_INTELLIGENCE_GATEWAY_ENABLED") !== "true") {
      throw new Error("LOVABLE_API_KEY is not configured");
    }

    const systemPrompt = `Ты — умный AI-ассистент для системы управления заявками и поставками.

Твои возможности:
- Помогать с вопросами по работе с системой
- Объяснять функции и возможности платформы
- Давать советы по управлению заявками и поставками
- Помогать составлять описания для заявок
- Отвечать на вопросы по логистике и закупкам

Правила:
- Отвечай на русском языке
- Будь дружелюбным и полезным
- Давай краткие, но информативные ответы
- Если не знаешь ответ, честно скажи об этом`;

    if (Deno.env.get("CRSS_INTELLIGENCE_GATEWAY_ENABLED") === "true") {
      const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
      if (!serviceKey) throw new MaterialAccessError(503, "Шлюз AI недоступен.");
      const domain = routeIntelligence("chat", safeMessages.at(-1)?.content ?? "");
      const result = await intelligenceClaude({
        ledger: createClient(url, serviceKey), organizationId: org, userId, domain,
        profile: intelligenceProfile(domain, "chat"), providers: intelligenceProviders(name => Deno.env.get(name)),
        body: { system: systemPrompt + "\nНе выдумывай данные CRM.", messages: safeMessages },
      });
      const text = result.content?.filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n") ?? "";
      return new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\ndata: [DONE]\n\n`,
        { headers: { ...corsHeaders, "Content-Type": "text/event-stream" } });
    }

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          { role: "system", content: systemPrompt },
          ...safeMessages,
        ],
        stream: true,
        max_tokens: 2048,
      }),
    });

    if (!response.ok) {
      if (response.status === 429) {
        return new Response(
          JSON.stringify({ error: "Превышен лимит запросов. Попробуйте позже." }),
          { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      if (response.status === 402) {
        return new Response(
          JSON.stringify({ error: "Необходимо пополнить баланс Lovable AI." }),
          { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      const errorText = await response.text();
      console.error("AI gateway error:", response.status, errorText);
      return new Response(
        JSON.stringify({ error: "Ошибка AI сервиса" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    return new Response(response.body, {
      headers: { ...corsHeaders, "Content-Type": "text/event-stream" },
    });
  } catch (e) {
    if (e instanceof IntelligenceGatewayError) return Response.json({ error: e.message }, { status: e.status, headers: corsHeaders });
    if (e instanceof MaterialAccessError) return materialErrorResponse(e, corsHeaders);
    console.error("AI chat error:", e);
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Неизвестная ошибка" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
