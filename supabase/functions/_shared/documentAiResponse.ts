import { createClient } from "npm:@supabase/supabase-js@2";
import { intelligenceClaude, intelligenceDocument, IntelligenceGatewayError, intelligenceProfile } from "./intelligenceGateway.ts";
import { intelligenceProviders } from "./intelligenceProviders.ts";
import type { IntelligenceDomain } from "./intelligenceRouting.ts";
import { MaterialAccessError } from "./materialStatementAccess.ts";

type DocumentRequest = {
  organizationId: string; userId: string; domain: IntelligenceDomain; prompt: string;
  dataUrl?: string; maxOutput: number;
};

// Call only after the endpoint has checked the user's access to the source document.
export async function documentAiResponse(input: DocumentRequest, legacy: () => Promise<Response>): Promise<Response> {
  if (Deno.env.get("CRSS_DOCUMENT_GATEWAY_ENABLED") !== "true" &&
      Deno.env.get("CRSS_INTELLIGENCE_GATEWAY_ENABLED") !== "true") return legacy();
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new MaterialAccessError(503, "Шлюз документов AI не настроен.");
  const common = {
    ledger: createClient(url, key), organizationId: input.organizationId, userId: input.userId,
    domain: input.domain, profile: intelligenceProfile(input.domain, "document"),
    providers: intelligenceProviders(name => Deno.env.get(name)),
  };
  try {
    const result = input.dataUrl
      ? await intelligenceDocument({ ...common, prompt: input.prompt, dataUrl: input.dataUrl,
          maxOutput: Math.min(input.maxOutput, 16000), inputTokenCeiling: Number(Deno.env.get("CRSS_DOCUMENT_INPUT_CEILING")) })
      : await intelligenceClaude({ ...common, body: { messages: [{ role: "user", content: input.prompt }] } });
    const content = result.content.filter((block: any) => block.type === "text").map((block: any) => block.text).join("\n");
    return Response.json({ choices: [{ message: { content }, finish_reason: result.stop_reason === "max_tokens" ? "length" : (result.stop_reason ?? "stop") }] });
  } catch (error) {
    if (error instanceof IntelligenceGatewayError) throw new MaterialAccessError(error.status, error.message);
    throw error;
  }
}
