import { openAiPayload, openAiResult, type ProviderConfig } from "./intelligenceProviders.ts";
import type { IntelligenceDomain } from "./intelligenceRouting.ts";

export type IntelligenceProfile = "fast" | "work" | "complex";
export function intelligenceProfile(domain: IntelligenceDomain, action: string): IntelligenceProfile {
  if (action === "summary") return "fast";
  if (domain === "finance" || domain === "international") return "complex";
  return "work";
}

export class IntelligenceGatewayError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

type Ledger = { rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: any; error: any }> };
type GatewayOptions = {
  ledger: Ledger; organizationId: string; userId: string; profile: IntelligenceProfile;
  domain: IntelligenceDomain; body: Record<string, unknown>; apiKey?: string; allowedModels?: string[]; providers?: ProviderConfig; fetcher?: typeof fetch;
  maxOutput?: number; deepOpenai?: boolean; expectedProvider?: string; expectedReply?: string; expectedModel?: string;
};

// Binary input is accepted only through the dedicated, validated document entry point.
export async function intelligenceClaude(options: GatewayOptions) {
  return runIntelligence(options);
}

export async function intelligenceDocument(options: Omit<GatewayOptions, "body"> & {
  prompt: string; dataUrl: string; maxOutput?: number; inputTokenCeiling: number;
}) {
  const match = /^data:(application\/pdf|image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/i.exec(options.dataUrl);
  if (!match || match[2].length % 4 !== 0 || match[2].length > 28000000 ||
      !options.domain || options.prompt.length > 60000)
    throw new IntelligenceGatewayError(400, "Некорректный документ AI.");
  return runIntelligence({ ...options, body: { messages: [{ role: "user", content: options.prompt }] } },
    { url: options.dataUrl, maxOutput: options.maxOutput, inputTokenCeiling: options.inputTokenCeiling });
}

async function runIntelligence(options: GatewayOptions, document?: { url: string; maxOutput?: number; inputTokenCeiling: number }) {
  const { ledger, organizationId, userId, profile, body, apiKey, allowedModels } = options;
  if (!options.domain) throw new IntelligenceGatewayError(403, "Профиль AI не указан.");
  {
    const access = await ledger.rpc("intelligence_domain_allowed", { p_org: organizationId, p_user: userId, p_domain: options.domain });
    if (access.error) throw new IntelligenceGatewayError(503, "Проверка доступа AI недоступна.");
    if (access.data !== true) throw new IntelligenceGatewayError(403, "Нет доступа к этому профилю AI.");
  }
  const serialized = JSON.stringify(body);
  const unsupported = (value: unknown): boolean => {
    if (!value || typeof value !== "object") return false;
    if (Array.isArray(value)) return value.some(unsupported);
    const obj = value as Record<string, unknown>;
    return ["image", "image_url", "document", "audio", "video"].includes(String(obj.type)) ||
      "cache_control" in obj || Object.values(obj).some(unsupported);
  };
  if (serialized.length > 120000 || unsupported(body))
    throw new IntelligenceGatewayError(400, "Для этого содержимого требуется отдельная обработка.");
  // UTF-8 byte length plus protocol headroom is a conservative estimate for text.
  // Document models have provider-specific image/PDF tokenization. Reserve a full
  // model context ceiling, configured conservatively by the operator.
  const documentCeiling = document ? document.inputTokenCeiling : 0;
  if (document && (!Number.isSafeInteger(documentCeiling) || documentCeiling < 4096 || documentCeiling > 10000000))
    throw new IntelligenceGatewayError(503, "Лимит контекста документов AI не настроен.");
  const inputCeiling = new TextEncoder().encode(serialized).length + 4096 + documentCeiling;
  const requestedOutput = document?.maxOutput ?? options.maxOutput ?? 16000;
  if (!Number.isSafeInteger(requestedOutput) || requestedOutput < 1 || requestedOutput > 16000)
    throw new IntelligenceGatewayError(400, "Некорректный лимит ответа AI.");
  const { data, error } = await (options.deepOpenai
    ? ledger.rpc("reserve_intelligence_deep_usage", {p_org:organizationId,p_user:userId,p_input:inputCeiling,p_output:requestedOutput})
    : ledger.rpc("reserve_intelligence_usage", {
      p_org: organizationId, p_user: userId, p_profile: profile, p_input: inputCeiling, p_output: requestedOutput,
    }));
  const reservation = Array.isArray(data) ? data[0] : null;
  if (error || !reservation?.reservation_id) {
    throw new IntelligenceGatewayError(error?.message?.includes("budget exceeded") ? 429 : 503,
      error?.message?.includes("budget exceeded") ? "Лимит расходов AI исчерпан." : "Настройки AI недоступны.");
  }
  const settle = async (input: number | null, output: number | null, failed: boolean) => {
    const result = await ledger.rpc("settle_intelligence_usage", {
      p_id: reservation.reservation_id, p_input: input, p_output: output, p_failed: failed,
    });
    // On failure the reservation remains charged until an administrator reconciles it.
    if (result.error) throw new IntelligenceGatewayError(503, "Не удалось учесть расход AI.");
  };
  const provider = options.providers?.[reservation.provider] ?? (reservation.provider === "anthropic" && !options.providers ? { key: apiKey, models: allowedModels ?? [] } : undefined);
  const outputCeiling = Math.min(requestedOutput, reservation.max_output_tokens ?? 2048);
  if ((options.deepOpenai && reservation.provider !== "openai") ||
      (options.expectedModel && reservation.model !== options.expectedModel) ||
      (options.expectedProvider && reservation.provider !== options.expectedProvider) ||
      (document && !["lovable", "openai"].includes(reservation.provider)) || !provider?.key || !provider.models.includes(reservation.model) || !Number.isSafeInteger(outputCeiling) || outputCeiling < 1) {
    await settle(null, null, true);
    throw new IntelligenceGatewayError(503, "Модель AI не разрешена настройками сервера.");
  }
  let response: Response;
  try {
    const lovable = reservation.provider === "lovable";
    const openai = reservation.provider === "openai" || lovable;
    if (!openai && reservation.provider !== "anthropic") throw new Error("unsupported provider");
    const endpoint = lovable ? "https://ai.gateway.lovable.dev/v1/chat/completions"
      : openai ? "https://api.openai.com/v1/chat/completions" : "https://api.anthropic.com/v1/messages";
    response = await (options.fetcher ?? fetch)(endpoint, {
      method: "POST", signal: AbortSignal.timeout(document ? 120000 : 60000),
      headers: openai ? { Authorization: `Bearer ${provider.key}`, "Content-Type": "application/json" }
        : { "x-api-key": provider.key, "anthropic-version": "2023-06-01", "Content-Type": "application/json" },
      body: JSON.stringify(document ? {
        model: reservation.model,
        ...(lovable ? { max_tokens: outputCeiling } : { max_completion_tokens: outputCeiling,
          ...(reservation.model === "gpt-6-luna" ? { reasoning_effort: "none" } : {}) }),
        messages: [{ role: "user", content: [
          { type: "text", text: String((body.messages as any[])[0].content) },
          ...(!lovable && document.url.startsWith("data:application/pdf;")
            ? [{ type: "file", file: { filename: "document.pdf", file_data: document.url } }]
            : [{ type: "image_url", image_url: { url: document.url } }]),
        ] }],
      } : openai ? openAiPayload(body, reservation.model, outputCeiling, lovable) : { ...body, model: reservation.model, max_tokens: outputCeiling }),
    });
    if (!response.ok) throw new Error("provider unavailable");
    const raw = await response.json();
    const result = openai ? openAiResult(raw) : raw;
    const input = result.usage?.input_tokens;
    const output = result.usage?.output_tokens;
    if (!Number.isSafeInteger(input) || input < 0 || !Number.isSafeInteger(output) || output < 0)
      throw new Error("usage unavailable");
    // A completed provider call is billable even when the probe response is unusable.
    await settle(input, output, false);
    if (options.expectedReply && (result.stop_reason !== "stop" || result.content?.length !== 1 ||
        result.content[0]?.type !== "text" || String(result.content[0].text).trim() !== options.expectedReply)) {
      throw new IntelligenceGatewayError(502, "Модель не вернула ожидаемый ответ.");
    }
    return result;
  } catch (error) {
    if (error instanceof IntelligenceGatewayError) throw error;
    await settle(null, null, true);
    throw new IntelligenceGatewayError(502, "Провайдер AI временно недоступен.");
  }
}
