import { test, expect } from "bun:test";
import { intelligenceClaude, intelligenceProfile, IntelligenceGatewayError } from "../supabase/functions/_shared/intelligenceGateway";

function fixture(options: { model?: string; budget?: boolean; fail?: boolean; settleFail?: boolean } = {}) {
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  let providerCalls = 0;
  const ledger = { rpc: async (name: string, args: Record<string, unknown>) => {
    calls.push({ name, args });
    if (name === "reserve_intelligence_usage") return options.budget
      ? { error: { message: "budget exceeded" }, data: null }
      : { error: null, data: [{ reservation_id: "reservation", provider: "anthropic", model: options.model ?? "approved" }] };
    return { data: null, error: options.settleFail ? { message: "offline" } : null };
  } };
  const fetcher = (async (_url: any, init: any) => {
    providerCalls++;
    expect(JSON.parse(init.body).model).toBe("approved");
    return options.fail ? new Response("", { status: 529 }) : Response.json({ usage: { input_tokens: 100, output_tokens: 20 }, content: [] });
  }) as typeof fetch;
  const input = { ledger, organizationId: "org", userId: "user", profile: "work" as const,
    body: { system: "test", messages: [{ role: "user", content: "Привет" }] },
    apiKey: "test", allowedModels: ["approved"], fetcher };
  return { calls, input, providerCalls: () => providerCalls };
}
test("profile selection is deterministic", () => {
  expect(intelligenceProfile("finance", "chat")).toBe("complex");
  expect(intelligenceProfile("executive", "summary")).toBe("fast");
  expect(intelligenceProfile("logistics", "chat")).toBe("work");
});
test("usage is reserved before provider and settled with reported tokens", async () => {
  const f = fixture(); await intelligenceClaude(f.input);
  expect(f.calls.map(c => c.name)).toEqual(["reserve_intelligence_usage", "settle_intelligence_usage"]);
  expect(f.calls[1].args).toMatchObject({ p_input: 100, p_output: 20, p_failed: false });
});
test("budget and model denial never contact provider", async () => {
  for (const opts of [{ budget: true }, { model: "unapproved" }]) {
    const f = fixture(opts); await expect(intelligenceClaude(f.input)).rejects.toBeInstanceOf(IntelligenceGatewayError);
    expect(f.providerCalls()).toBe(0);
  }
});
test("unknown provider outcome keeps reservation charged", async () => {
  const f = fixture({ fail: true }); await expect(intelligenceClaude(f.input)).rejects.toBeInstanceOf(IntelligenceGatewayError);
  expect(f.calls[1].args).toMatchObject({ p_failed: true, p_input: null, p_output: null });
});
test("ledger failure prevents returning an unaccounted response", async () => {
  const f = fixture({ settleFail: true }); await expect(intelligenceClaude(f.input)).rejects.toBeInstanceOf(IntelligenceGatewayError);
});
test("binary content is denied before reservation", async () => {
  const f = fixture(); (f.input.body.messages[0] as any).content = [{ type: "image" }];
  await expect(intelligenceClaude(f.input)).rejects.toBeInstanceOf(IntelligenceGatewayError);
  expect(f.calls).toHaveLength(0);
});

test("OpenAI tool exchange is converted in both directions and respects configured output cap", async () => {
  const calls: string[] = [];
  const ledger = { rpc: async (name: string) => {
    calls.push(name);
    return { error: null, data: name.startsWith("reserve") ? [{ reservation_id: "r", provider: "openai", model: "approved", max_output_tokens: 3000 }] : null };
  } };
  const fetcher = (async (url: any, init: any) => {
    expect(url).toBe("https://api.openai.com/v1/chat/completions");
    const body = JSON.parse(init.body);
    expect(body.max_completion_tokens).toBe(3000);
    expect(body.messages[2].tool_calls[0].id).toBe("call_1");
    expect(body.messages[3].role).toBe("tool");
    expect(body.tools[0].function.name).toBe("search");
    return Response.json({ choices: [{ message: { tool_calls: [{ id: "call_2", function: { name: "search", arguments: '{"q":"test"}' } }] } }], usage: { prompt_tokens: 42, completion_tokens: 9 } });
  }) as typeof fetch;
  const result = await intelligenceClaude({ ledger, organizationId: "org", userId: "user", profile: "work",
    providers: { openai: { key: "test", models: ["approved"] } }, fetcher,
    body: { system: "system", tools: [{ name: "search", input_schema: { type: "object" } }],
      messages: [{ role: "user", content: "search" }, { role: "assistant", content: [{ type: "tool_use", id: "call_1", name: "search", input: {} }] },
        { role: "user", content: [{ type: "tool_result", tool_use_id: "call_1", content: "found" }] }] } });
  expect(result.content).toEqual([{ type: "tool_use", id: "call_2", name: "search", input: { q: "test" } }]);
  expect(calls).toEqual(["reserve_intelligence_usage", "settle_intelligence_usage"]);
});

test("Lovable gateway uses its fixed endpoint and compatible token field", async () => {
  const ledger = { rpc: async (name: string) => ({ error: null, data: name.startsWith("reserve")
    ? [{ reservation_id: "r", provider: "lovable", model: "google/test", max_output_tokens: 2048 }] : null }) };
  const fetcher = (async (url: any, init: any) => {
    expect(url).toBe("https://ai.gateway.lovable.dev/v1/chat/completions");
    const payload = JSON.parse(init.body);
    expect(payload.max_tokens).toBe(2048); expect(payload.max_completion_tokens).toBeUndefined();
    return Response.json({ choices: [{ message: { content: "Ответ" } }], usage: { prompt_tokens: 10, completion_tokens: 5 } });
  }) as typeof fetch;
  const result = await intelligenceClaude({ ledger, organizationId: "org", userId: "user", profile: "fast",
    providers: { lovable: { key: "test", models: ["google/test"] } }, body: { messages: [{ role: "user", content: "Привет" }] }, fetcher });
  expect(result.content).toEqual([{ type: "text", text: "Ответ" }]);
});

test("domain denial stops before reserving or contacting a provider", async () => {
  const calls: string[] = [];
  const ledger = { rpc: async (name: string) => { calls.push(name); return { data: false, error: null }; } };
  await expect(intelligenceClaude({ ledger, organizationId: "org", userId: "user", profile: "work",
    domain: "finance", body: { messages: [] }, apiKey: "test", allowedModels: ["approved"] }))
    .rejects.toMatchObject({ status: 403 });
  expect(calls).toEqual(["intelligence_domain_allowed"]);
});
