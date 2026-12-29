import { openAiPayload, openAiResult } from "./intelligenceProviders.ts";
export const CLAUDE_MODEL = "claude-sonnet-5-5";
export async function callClaude(apiKey: string, body: Record<string, unknown>, fetcher = fetch) {
  const signal = AbortSignal.timeout(60_000);
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetcher("https://api.anthropic.com/v1/messages", {
      method: "POST", signal,
      headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "Content-Type": "application/json" },
      body: JSON.stringify({ max_tokens: 2048, ...body, model: CLAUDE_MODEL }),
    });
    if ([429, 529].includes(response.status) && attempt < 2) {
      await response.body?.cancel();
      await new Promise(resolve => setTimeout(resolve, 1000 * 2 ** attempt));
      continue;
    }
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.error("Anthropic error", response.status, detail.slice(0, 500));
      throw new Error(/credit balance/i.test(detail) ? "На счёте Anthropic закончились средства. Пополните баланс в Anthropic Console." : response.status === 404 ? "Указанная модель Claude недоступна в Anthropic. Требуется проверить её название." : response.status === 401 ? "Anthropic отклонил ключ. Проверьте настройку доступа." : "Claude временно недоступен. Попробуйте позже.");
    }
    return await response.json();
  }
  throw new Error("Claude перегружен. Попробуйте позже.");
}

// Direct (non-gateway) assistant calls: the organisation's OpenAI key when it is set, otherwise Anthropic.
// Chat Completions accepts function tools only on the model that can switch reasoning off, so tool calls use it.
export const OPENAI_MODEL = "gpt-6.2-sol";
export const OPENAI_TOOL_MODEL = "gpt-6-luna";
export type AssistantProvider = { provider: "openai" | "anthropic"; key: string };
export function assistantProvider(get: (name: string) => string | undefined): AssistantProvider | null {
  const openai = get("OPENAI_API_KEY");
  if (openai) return { provider: "openai", key: openai };
  const anthropic = get("ANTHROPIC_API_KEY");
  return anthropic ? { provider: "anthropic", key: anthropic } : null;
}
// Takes and returns the Anthropic message shape, so callers stay provider-neutral.
export async function callAssistantModel(target: AssistantProvider, body: Record<string, unknown>, fetcher = fetch) {
  if (target.provider === "anthropic") return callClaude(target.key, body, fetcher);
  const payload = openAiPayload(body, body.tools ? OPENAI_TOOL_MODEL : OPENAI_MODEL, Number(body.max_tokens) || 2048);
  const signal = AbortSignal.timeout(90_000);
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetcher("https://api.openai.com/v1/chat/completions", {
      method: "POST", signal,
      headers: { Authorization: `Bearer ${target.key}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const detail = response.ok ? "" : await response.text().catch(() => "");
    const noFunds = /insufficient_quota|billing/i.test(detail);
    if ([429, 500, 503].includes(response.status) && !noFunds && attempt < 2) {
      await new Promise(resolve => setTimeout(resolve, 1000 * 2 ** attempt));
      continue;
    }
    if (!response.ok) {
      console.error("OpenAI error", response.status, detail.slice(0, 500));
      throw new Error(noFunds ? "На счёте OpenAI закончились средства. Пополните баланс в кабинете OpenAI." : response.status === 404 ? "Указанная модель OpenAI недоступна. Требуется проверить её название." : response.status === 401 ? "OpenAI отклонил ключ. Проверьте настройку доступа." : "AI временно недоступен. Попробуйте позже.");
    }
    const result = openAiResult(await response.json());
    // Callers detect truncation by Anthropic's name for it.
    return result.stop_reason === "length" ? { ...result, stop_reason: "max_tokens" } : result;
  }
  throw new Error("AI перегружен. Попробуйте позже.");
}
