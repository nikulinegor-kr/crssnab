import { createClient } from "npm:@supabase/supabase-js@2";
import { intelligenceClaude, intelligenceProfile, IntelligenceGatewayError } from "./intelligenceGateway.ts";
import { intelligenceProviders } from "./intelligenceProviders.ts";
import type { IntelligenceDomain } from "./intelligenceRouting.ts";
import { MaterialAccessError } from "./materialStatementAccess.ts";

// Adapter for server-owned legacy prompts. Never accept a provider URL or payload from a client.
export async function legacyAiGateway(context: { organizationId: string; userId: string; domain: IntelligenceDomain },
  init: RequestInit, legacy: () => Promise<Response>): Promise<Response> {
  if (Deno.env.get("CRSS_INTELLIGENCE_GATEWAY_ENABLED") !== "true") return legacy();
  const url = Deno.env.get("SUPABASE_URL"), key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key || typeof init.body !== "string") throw new MaterialAccessError(503, "Шлюз AI недоступен.");
  const payload = JSON.parse(init.body);
  const system = (payload.messages ?? []).filter((m: any) => m.role === "system").map((m: any) => m.content).join("\n");
  const messages = (payload.messages ?? []).filter((m: any) => m.role === "user" || m.role === "assistant")
    .map((m: any) => ({ role: m.role, content: m.content }));
  const tools = (payload.tools ?? []).filter((t: any) => t.type === "function").map((t: any) => ({
    name: t.function.name, description: t.function.description, input_schema: t.function.parameters,
  }));
  try {
    const result = await intelligenceClaude({ ...context, ledger: createClient(url, key),
      profile: intelligenceProfile(context.domain, "document"), providers: intelligenceProviders(n => Deno.env.get(n)),
      body: { system, messages, ...(tools.length ? { tools } : {}),
        ...(payload.tool_choice?.function?.name ? { tool_choice: { type: "tool", name: payload.tool_choice.function.name } } : {}) } });
    const content = result.content.filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n");
    const calls = result.content.filter((b: any) => b.type === "tool_use").map((b: any) => ({
      id: b.id, type: "function", function: { name: b.name, arguments: JSON.stringify(b.input) },
    }));
    return Response.json({ choices: [{ message: { content, ...(calls.length ? { tool_calls: calls } : {}) } }] });
  } catch (error) {
    if (error instanceof IntelligenceGatewayError) throw new MaterialAccessError(error.status, error.message);
    throw error;
  }
}
