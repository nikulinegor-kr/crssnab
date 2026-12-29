export type ProviderConfig = Record<string, { key: string; models: string[] }>;
// Standard short-context USD rates, in micro-USD per million tokens.
// https://developers.openai.com/api/docs/pricing
export const openAiCatalog: Record<string, { input: number; output: number }> = {
  "gpt-6-luna": { input: 100000, output: 500000 },
  "gpt-6.2-sol": { input: 2000000, output: 10000000 },
};
// Standard text estimates per million tokens in micro-USD. Verify against workspace AI usage.
export const lovableCatalog: Record<string, { input: number; output: number }> = {
  "google/gemini-3.1-flash-lite": { input: 250000, output: 1500000 },
};
export function intelligenceProviders(get: (name: string) => string | undefined): ProviderConfig {
  const models = (name: string) => (get(name) ?? "").split(",").map(s => s.trim()).filter(Boolean);
  return {
    anthropic: { key: get("ANTHROPIC_API_KEY") ?? "", models: models("CRSS_ANTHROPIC_MODELS") },
    lovable: { key: get("LOVABLE_API_KEY") ?? "", models: (get("CRSS_LOVABLE_MODELS") ?? Object.keys(lovableCatalog).join(","))
      .split(",").map(s => s.trim()).filter(s => Object.prototype.hasOwnProperty.call(lovableCatalog,s)) },
    openai: { key: get("OPENAI_API_KEY") ?? "", models: (get("CRSS_OPENAI_MODELS") ?? Object.keys(openAiCatalog).join(","))
      .split(",").map(s => s.trim()).filter(s => Object.prototype.hasOwnProperty.call(openAiCatalog, s)) },
  };
}

type Message = { role: string; content: any };
export function openAiPayload(body: Record<string, any>, model: string, maxTokens: number, lovable = false) {
  const messages: any[] = [];
  if (body.system) messages.push({ role: "system", content: typeof body.system === "string" ? body.system : JSON.stringify(body.system) });
  for (const message of (body.messages ?? []) as Message[]) {
    if (!Array.isArray(message.content)) {
      messages.push({ role: message.role, content: message.content });
      continue;
    }
    const blocks = message.content;
    const texts = blocks.filter(b => b.type === "text").map(b => b.text).join("\n");
    // Attached files (base64 image or PDF) travel as OpenAI content parts; the gateway rejects them earlier.
    const media = blocks.filter(b => ["image", "document"].includes(b.type));
    if (media.length) {
      if (blocks.length !== media.length + blocks.filter(b => b.type === "text").length || media.some(b => b.source?.type !== "base64"))
        throw new Error("unsupported message block");
      messages.push({ role: message.role, content: [
        ...media.map(b => {
          const url = `data:${b.source.media_type};base64,${b.source.data}`;
          return b.type === "image" ? { type: "image_url", image_url: { url } }
            : { type: "file", file: { filename: "document.pdf", file_data: url } };
        }),
        ...(texts ? [{ type: "text", text: texts }] : []),
      ] });
      continue;
    }
    const calls = blocks.filter(b => b.type === "tool_use").map(b => ({
      id: b.id, type: "function", function: { name: b.name, arguments: JSON.stringify(b.input) },
    }));
    if (texts || calls.length) messages.push({ role: message.role, content: texts || null, ...(calls.length ? { tool_calls: calls } : {}) });
    for (const block of blocks.filter(b => b.type === "tool_result")) {
      messages.push({ role: "tool", tool_call_id: block.tool_use_id, content: typeof block.content === "string" ? block.content : JSON.stringify(block.content) });
    }
    if (blocks.some(b => !["text", "tool_use", "tool_result"].includes(b.type))) throw new Error("unsupported message block");
  }
  return { model, messages,
    ...(!lovable && model === "gpt-6-luna" ? { reasoning_effort: "none" } : {}),
    ...(body.tool_choice?.type === "tool" ? { tool_choice: { type: "function", function: { name: body.tool_choice.name } } } : {}), ...(lovable ? { max_tokens: maxTokens } : { max_completion_tokens: maxTokens }),
    ...(body.tools ? { tools: body.tools.map((t: any) => ({ type: "function", function: {
      name: t.name, description: t.description, parameters: t.input_schema,
    } })) } : {}) };
}
export function openAiResult(result: any) {
  const message = result.choices?.[0]?.message;
  if (!message) throw new Error("missing response");
  const content: any[] = [];
  if (message.content) content.push({ type: "text", text: message.content });
  for (const call of message.tool_calls ?? []) {
    const input = JSON.parse(call.function.arguments);
    if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("invalid tool arguments");
    content.push({ type: "tool_use", id: call.id, name: call.function.name, input });
  }
  return { content, stop_reason: result.choices?.[0]?.finish_reason, usage: { input_tokens: result.usage?.prompt_tokens, output_tokens: result.usage?.completion_tokens } };
}
