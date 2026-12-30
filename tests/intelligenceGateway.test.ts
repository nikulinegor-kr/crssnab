import { test, expect } from "bun:test";
import { intelligenceClaude, intelligenceProfile, IntelligenceGatewayError } from "../supabase/functions/_shared/intelligenceGateway";
import { intelligenceProviders, openAiPayload } from "../supabase/functions/_shared/intelligenceProviders";

test("OpenAI catalog is server-configured and ignores unknown models", () => {
  const env: Record<string, string> = { OPENAI_API_KEY: "server-only", CRSS_OPENAI_MODELS: "gpt-6-luna,unknown" };
  expect(intelligenceProviders(k => env[k]).openai).toEqual({ key: "server-only", models: ["gpt-6-luna"] });
  expect(intelligenceProviders(() => undefined).openai.key).toBe("");
  expect(openAiPayload({ messages: [] }, "gpt-6-luna", 64).reasoning_effort).toBe("none");
});

test("connection test caps output, checks provider and settles usage", async () => {
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const ledger = { rpc: async (name: string, args: Record<string, unknown>) => {
    calls.push({ name, args });
    return { error: null, data: name === "intelligence_domain_allowed" ? true : name.startsWith("reserve")
      ? [{ reservation_id: "r", provider: "openai", model: "gpt-6-luna", max_output_tokens: 64 }] : null };
  } };
  let reply = "OK";
  const fetcher = (async (_url: unknown, init: RequestInit) => {
    const payload = JSON.parse(String(init.body));
    expect(payload.max_completion_tokens).toBe(64);
    expect(payload.reasoning_effort).toBe("none");
    return Response.json({ choices: [{ finish_reason: "stop", message: { content: reply } }], usage: { prompt_tokens: 10, completion_tokens: 1 } });
  }) as typeof fetch;
  const probe = (expectedModel = "gpt-6-luna") => intelligenceClaude({ expectedModel, expectedReply: "OK", ledger, organizationId: "org", userId: "user", profile: "fast", domain: "crm",
    providers: { openai: { key: "test", models: ["gpt-6-luna"] } }, expectedProvider: "openai", maxOutput: 64,
    body: { messages: [{ role: "user", content: "OK" }] }, fetcher });
  await probe();
  expect(calls[1].args.p_output).toBe(64);
  expect(calls[2].args).toMatchObject({ p_input: 10, p_output: 1, p_failed: false });
  reply = "";
  await expect(probe()).rejects.toMatchObject({ status: 502 });
  expect(calls[5].args).toMatchObject({ p_input: 10, p_output: 1, p_failed: false });
  await expect(probe("other")).rejects.toMatchObject({ status: 503 });
  expect(calls).toHaveLength(9);
});

function fixture(options: { model?: string; budget?: boolean; fail?: boolean; settleFail?: boolean } = {}) {
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  let providerCalls = 0;
  const ledger = { rpc: async (name: string, args: Record<string, unknown>) => {
    calls.push({ name, args });
    if (name === "intelligence_domain_allowed") return { error: null, data: true };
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
  const input = { ledger, organizationId: "org", userId: "user", profile: "work" as const, domain: "crm" as const,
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
  expect(f.calls.map(c => c.name)).toEqual(["intelligence_domain_allowed", "reserve_intelligence_usage", "settle_intelligence_usage"]);
  expect(f.calls[2].args).toMatchObject({ p_input: 100, p_output: 20, p_failed: false });
});
test("budget and model denial never contact provider", async () => {
  for (const opts of [{ budget: true }, { model: "unapproved" }]) {
    const f = fixture(opts); await expect(intelligenceClaude(f.input)).rejects.toBeInstanceOf(IntelligenceGatewayError);
    expect(f.providerCalls()).toBe(0);
  }
});
test("unknown provider outcome keeps reservation charged", async () => {
  const f = fixture({ fail: true }); await expect(intelligenceClaude(f.input)).rejects.toBeInstanceOf(IntelligenceGatewayError);
  expect(f.calls[2].args).toMatchObject({ p_failed: true, p_input: null, p_output: null });
});
test("ledger failure prevents returning an unaccounted response", async () => {
  const f = fixture({ settleFail: true }); await expect(intelligenceClaude(f.input)).rejects.toBeInstanceOf(IntelligenceGatewayError);
});
test("binary content is denied before reservation", async () => {
  const f = fixture(); (f.input.body.messages[0] as any).content = [{ type: "image" }];
  await expect(intelligenceClaude(f.input)).rejects.toBeInstanceOf(IntelligenceGatewayError);
  expect(f.calls.map(c=>c.name)).toEqual(["intelligence_domain_allowed"]);
});

test("OpenAI tool exchange is converted in both directions and respects configured output cap", async () => {
  const calls: string[] = [];
  const ledger = { rpc: async (name: string) => {
    calls.push(name);
    if (name === "intelligence_domain_allowed") return { error:null, data:true };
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
  const result = await intelligenceClaude({ ledger, organizationId: "org", userId: "user", profile: "work", domain: "crm",
    providers: { openai: { key: "test", models: ["approved"] } }, fetcher,
    body: { system: "system", tools: [{ name: "search", input_schema: { type: "object" } }],
      messages: [{ role: "user", content: "search" }, { role: "assistant", content: [{ type: "tool_use", id: "call_1", name: "search", input: {} }] },
        { role: "user", content: [{ type: "tool_result", tool_use_id: "call_1", content: "found" }] }] } });
  expect(result.content).toEqual([{ type: "tool_use", id: "call_2", name: "search", input: { q: "test" } }]);
  expect(calls).toEqual(["intelligence_domain_allowed", "reserve_intelligence_usage", "settle_intelligence_usage"]);
});

test("Lovable gateway uses its fixed endpoint and compatible token field", async () => {
  const ledger = { rpc: async (name: string) => ({ error: null, data: name === "intelligence_domain_allowed" ? true : name.startsWith("reserve")
    ? [{ reservation_id: "r", provider: "lovable", model: "google/test", max_output_tokens: 2048 }] : null }) };
  const fetcher = (async (url: any, init: any) => {
    expect(url).toBe("https://ai.gateway.lovable.dev/v1/chat/completions");
    const payload = JSON.parse(init.body);
    expect(payload.max_tokens).toBe(2048); expect(payload.max_completion_tokens).toBeUndefined();
    return Response.json({ choices: [{ message: { content: "Ответ" } }], usage: { prompt_tokens: 10, completion_tokens: 5 } });
  }) as typeof fetch;
  const result = await intelligenceClaude({ ledger, organizationId: "org", userId: "user", profile: "fast", domain: "crm",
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

test("document gateway rejects remote URLs and missing context ceilings before provider", async () => {
  const { intelligenceDocument } = await import("../supabase/functions/_shared/intelligenceGateway");
  const f = fixture();
  const common = { ...f.input, ledger: { rpc: async () => ({ data: true, error: null }) },
    domain: "finance" as const, inputTokenCeiling: 0, prompt: "Счёт" };
  await expect(intelligenceDocument({ ...common, dataUrl: "https://example.com/invoice.pdf" }))
    .rejects.toMatchObject({ status: 400 });
  await expect(intelligenceDocument({ ...common, dataUrl: "data:application/pdf;base64,YWJj" }))
    .rejects.toMatchObject({ status: 503 });
  expect(f.providerCalls()).toBe(0);
});

test("document gateway reserves context and forwards validated PDF only to Lovable", async () => {
  const { intelligenceDocument } = await import("../supabase/functions/_shared/intelligenceGateway");
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const ledger = { rpc: async (name: string, args: Record<string, unknown>) => {
    calls.push({ name, args });
    return { error: null, data: name === "intelligence_domain_allowed" ? true :
      name === "reserve_intelligence_usage" ? [{ reservation_id: "r", provider: "lovable", model: "google/test", max_output_tokens: 800 }] : null };
  } };
  const fetcher = (async (url: any, init: any) => {
    expect(url).toBe("https://ai.gateway.lovable.dev/v1/chat/completions");
    const body = JSON.parse(init.body);
    expect(body.max_tokens).toBe(500);
    expect(body.messages[0].content[1]).toEqual({type:"file",file:{filename:"document.pdf",file_data:"data:application/pdf;base64,YWJj"}});
    return Response.json({ choices: [{ finish_reason: "length", message: { content: "[]" } }], usage: { prompt_tokens: 100, completion_tokens: 50 } });
  }) as typeof fetch;
  const result = await intelligenceDocument({ ledger, organizationId: "org", userId: "user", profile: "complex",
    domain: "finance", prompt: "Счёт", dataUrl: "data:application/pdf;base64,YWJj", inputTokenCeiling: 1000000,
    maxOutput: 500, providers: { lovable: { key: "test", models: ["google/test"] } }, fetcher });
  expect(result.stop_reason).toBe("length");
  expect(calls.map(c => c.name)).toEqual(["intelligence_domain_allowed", "reserve_intelligence_usage", "settle_intelligence_usage"]);
  expect(calls[1].args.p_input).toBeGreaterThan(1000000);
  expect(calls[2].args).toMatchObject({ p_input: 100, p_output: 50 });
});

test("OpenAI document gateway sends PDF as file and settles usage", async () => {
  const { intelligenceDocument } = await import("../supabase/functions/_shared/intelligenceGateway");
  const calls: string[] = [];
  const ledger = { rpc: async (name: string) => {
    calls.push(name);
    return { error: null, data: name === "intelligence_domain_allowed" ? true :
      name === "reserve_intelligence_usage" ? [{ reservation_id: "r", provider: "openai", model: "approved", max_output_tokens: 800 }] : null };
  } };
  const fetcher = (async (url: any, init: any) => {
    expect(url).toBe("https://api.openai.com/v1/chat/completions");
    const body = JSON.parse(init.body);
    expect(body.max_completion_tokens).toBe(500);
    expect(body.messages[0].content[1]).toEqual({ type: "file", file: { filename: "document.pdf", file_data: "data:application/pdf;base64,YWJj" } });
    return Response.json({ choices: [{ finish_reason: "stop", message: { content: "{}" } }], usage: { prompt_tokens: 100, completion_tokens: 20 } });
  }) as typeof fetch;
  const result = await intelligenceDocument({ ledger, organizationId: "org", userId: "user", profile: "complex",
    domain: "finance", prompt: "Счёт", dataUrl: "data:application/pdf;base64,YWJj", inputTokenCeiling: 1000000,
    maxOutput: 500, providers: { openai: { key: "test", models: ["approved"] } }, fetcher });
  expect(result.content).toEqual([{ type: "text", text: "{}" }]);
  expect(calls).toEqual(["intelligence_domain_allowed", "reserve_intelligence_usage", "settle_intelligence_usage"]);
});

test("document gateway fails closed for unsupported providers", async () => {
  const { intelligenceDocument } = await import("../supabase/functions/_shared/intelligenceGateway");
  const f = fixture();
  const ledger = { rpc: async (name: string) => ({ error: null, data: name === "intelligence_domain_allowed" ? true :
    name === "reserve_intelligence_usage" ? [{ reservation_id: "r", provider: "anthropic", model: "approved" }] : null }) };
  await expect(intelligenceDocument({ ...f.input, ledger, domain: "finance", prompt: "Счёт",
    dataUrl: "data:application/pdf;base64,YWJj", inputTokenCeiling: 1000000 })).rejects.toMatchObject({ status: 503 });
  expect(f.providerCalls()).toBe(0);
});

test("explicit OpenAI deepening reserves the OpenAI profile without fallback",async()=>{
 const calls:string[]=[];
 const ledger={rpc:async(name:string)=>{calls.push(name);return {error:null,data:name==="intelligence_domain_allowed"?true:
   name==="reserve_intelligence_deep_usage"?[{reservation_id:"r",provider:"openai",model:"approved",max_output_tokens:128}]:null};}};
 const fetcher=(async(url:any)=>{expect(url).toBe("https://api.openai.com/v1/chat/completions");
  return Response.json({choices:[{message:{content:"Ответ"},finish_reason:"stop"}],usage:{prompt_tokens:10,completion_tokens:5}});}) as typeof fetch;
 await intelligenceClaude({ledger,organizationId:"org",userId:"user",domain:"crm",profile:"work",deepOpenai:true,
  providers:{openai:{key:"test",models:["approved"]}},fetcher,body:{messages:[{role:"user",content:"Вопрос и предыдущий ответ"}]}});
 expect(calls).toEqual(["intelligence_domain_allowed","reserve_intelligence_deep_usage","settle_intelligence_usage"]);
});

 test("executive tool selection is preserved for OpenAI and Lovable", () => {
  for (const lovable of [false, true]) {
    const payload = openAiPayload({ messages: [], tool_choice: { type: "tool", name: "executive_summary" } }, "test", 64, lovable);
    expect(payload.tool_choice).toEqual({ type: "function", function: { name: "executive_summary" } });
  }
});
