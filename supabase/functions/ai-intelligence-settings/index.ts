import { intelligenceProviders, openAiCatalog, lovableCatalog } from "../_shared/intelligenceProviders.ts";
import { intelligenceClaude, IntelligenceGatewayError } from "../_shared/intelligenceGateway.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { z } from "npm:zod@3.23.8";
import { materialUserClient } from "../_shared/materialStatementAuth.ts";
import { isUuid, MaterialAccessError, materialErrorResponse } from "../_shared/materialStatementAccess.ts";

const headers = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Content-Type": "application/json" };
const integer = z.number().int().positive().max(1_000_000_000_000).refine(Number.isSafeInteger);
const profile = z.object({
  profile: z.enum(["fast", "work", "complex"]), provider: z.enum(["anthropic","openai","lovable"]), model: z.string().min(1).max(100),
  input_rate: integer, output_rate: integer, max_output_tokens: z.number().int().min(2048).max(16000),
});
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("read"), organizationId: z.string().uuid() }),
  z.object({ action: z.literal("test_openai"), organizationId: z.string().uuid(), profile: z.enum(["fast", "work", "complex"]) }),
  z.object({ action: z.literal("configure"), organizationId: z.string().uuid(), monthly: integer, perUser: integer, lovableBudget: z.number().int().min(0).max(1_000_000_000_000).optional(),
    profiles: z.array(profile).length(3).refine(xs => new Set(xs.map(x => x.profile)).size === 3) }),
  z.object({ action: z.literal("access"), organizationId: z.string().uuid(), userId: z.string().uuid(),
    domain: z.enum(["executive","procurement","finance","materials","logistics","international","documents","crm","knowledge"]), allowed: z.boolean() }),
  z.object({ action: z.literal("feature"), organizationId: z.string().uuid(),
    domain: z.enum(["executive","procurement","finance","materials","logistics","international","documents","crm","knowledge"]), enabled: z.boolean() }),
  z.object({ action: z.literal("knowledge"), organizationId: z.string().uuid(), title: z.string().trim().min(1).max(200), content: z.string().trim().min(1).max(30000) }),
  z.object({ action: z.literal("instruction"), organizationId: z.string().uuid(),
    domain: z.enum(["executive","procurement","finance","materials","logistics","international","documents","crm","knowledge"]),
    content: z.string().trim().min(1).max(8000) }),
]);
Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  try {
    if (req.method !== "POST") throw new MaterialAccessError(405, "Метод не поддерживается.");
    const { db, userId, url } = await materialUserClient(req);
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success || !isUuid(parsed.data.organizationId)) throw new MaterialAccessError(400, "Проверьте настройки.");
    const input = parsed.data, org = input.organizationId;
    const admin = await db.rpc("user_is_org_admin", { _user_id: userId, _org_id: org });
    if (admin.error) throw new MaterialAccessError(503, "Проверка прав недоступна.");
    if (admin.data !== true) throw new MaterialAccessError(403, "Требуются права администратора.");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!serviceKey) throw new MaterialAccessError(503, "Сервис настроек недоступен.");
    const service = createClient(url, serviceKey);
    const providers = intelligenceProviders(name => Deno.env.get(name));
    const models = Object.fromEntries(Object.entries(providers).filter(([,p]) => p.key && p.models.length).map(([name,p]) => [name,p.models]));
    if (input.action === "test_openai") {
      if (!providers.openai.key) throw new MaterialAccessError(503, "Серверный ключ OpenAI не настроен.");
      const { data: saved, error } = await service.from("ai_intelligence_profiles")
        .select("provider,model,input_micro_usd_per_million,output_micro_usd_per_million")
        .eq("organization_id", org).eq("profile", input.profile).maybeSingle();
      const rate = saved && openAiCatalog[saved.model];
      if (error || !saved || saved.provider !== "openai" || !providers.openai.models.includes(saved.model) ||
          !rate || Number(saved.input_micro_usd_per_million) !== rate.input || Number(saved.output_micro_usd_per_million) !== rate.output)
        throw new MaterialAccessError(400, "Сначала сохраните профиль OpenAI с актуальным тарифом.");
      try {
        await intelligenceClaude({ ledger: service, organizationId: org, userId, profile: input.profile, domain: "crm",
          providers, expectedProvider: "openai", expectedModel: saved.model, expectedReply: "OK", maxOutput: 64,
          body: { messages: [{ role: "user", content: "Ответь одним словом: OK" }] } });
      } catch (error) {
        if (error instanceof IntelligenceGatewayError) throw new MaterialAccessError(error.status, error.message);
        throw error;
      }
      return Response.json({ success: true, model: saved.model }, { headers });
    }
    if (input.action === "configure") {
      if (input.profiles.some(p => !models[p.provider]?.includes(p.model))) throw new MaterialAccessError(400, "Модель не разрешена сервером.");
      const configuredProfiles = input.profiles.map(p => {
        const rate = p.provider === "openai" ? openAiCatalog[p.model] : p.provider === "lovable" ? lovableCatalog[p.model] : null;
        return rate ? { ...p, input_rate: rate.input, output_rate: rate.output } : p;
      });
      const { error } = await service.rpc("configure_intelligence_hybrid", { p_org: org, p_lovable:input.lovableBudget??null, p_monthly: input.monthly,
        p_user: input.perUser, p_profiles: configuredProfiles });
      if (error) throw new MaterialAccessError(503, "Не удалось сохранить настройки.");
      return Response.json({ success: true }, { headers });
    }
    if (input.action === "access") {
      const member = await db.rpc("user_has_org_access", { _user_id: input.userId, _org_id: org });
      if (member.error || member.data !== true) throw new MaterialAccessError(400, "Сотрудник не состоит в организации.");
      const { error } = await service.from("ai_intelligence_access").upsert({
        organization_id: org, user_id: input.userId, domain: input.domain, allowed: input.allowed, updated_at: new Date().toISOString(),
      });
      if (error) throw new MaterialAccessError(503, "Не удалось сохранить доступ.");
      return Response.json({ success: true }, { headers });
    }
    if (input.action === "feature") {
      const { error } = await service.from("ai_intelligence_features").upsert({
        organization_id:org, domain:input.domain, enabled:input.enabled, updated_by:userId, updated_at:new Date().toISOString(),
      });
      if (error) throw new MaterialAccessError(503, "Не удалось изменить функцию AI.");
      return Response.json({ success:true }, { headers });
    }
    if (input.action === "knowledge") {
      const { error } = await db.from("ai_intelligence_knowledge").insert({ organization_id: org, title: input.title, content: input.content, created_by: userId });
      if (error?.code === "42501") throw new MaterialAccessError(403, "Нет права на добавление материалов.");
      if (error) throw new MaterialAccessError(503, "Не удалось сохранить материал.");
      return Response.json({ success: true }, { headers });
    }
    if (input.action === "instruction") {
      const { data, error } = await service.rpc("append_intelligence_instruction", {
        p_org: org, p_domain: input.domain, p_content: input.content, p_user: userId,
      });
      if (error) throw new MaterialAccessError(503, "Не удалось сохранить инструкцию.");
      return Response.json({ version: data }, { headers });
    }
    const [limits, profiles, instructions, usage, recent, knowledge, access, members, features, providerUsage] = await Promise.all([
      db.from("ai_intelligence_limits").select("*").eq("organization_id", org).maybeSingle(),
      db.from("ai_intelligence_profiles").select("*").eq("organization_id", org),
      db.from("ai_intelligence_instructions").select("*").eq("organization_id", org).order("version", { ascending: false }).limit(200),
      service.rpc("intelligence_monthly_usage", { p_org: org }),
      db.from("ai_intelligence_usage").select("id,user_id,profile,model,status,charged_micro_usd,input_tokens,output_tokens,created_at")
        .eq("organization_id", org).order("created_at", { ascending: false }).limit(50),
      db.from("ai_intelligence_knowledge").select("id,title,content,created_at").eq("organization_id", org).order("created_at", { ascending: false }).limit(100),
      service.from("ai_intelligence_access").select("user_id,domain,allowed").eq("organization_id", org),
      db.from("user_organizations").select("user_id").eq("organization_id", org).eq("is_active", true).limit(1000),
      service.from("ai_intelligence_features").select("domain,enabled").eq("organization_id",org),
      service.rpc("intelligence_usage_by_provider",{p_org:org}),
    ]);
    if ([limits, profiles, instructions, usage, recent, knowledge, access, members, features, providerUsage].some(r => r.error)) throw new MaterialAccessError(503, "Настройки AI недоступны.");
    const ids = (members.data ?? []).map((m: any) => m.user_id);
    const names = ids.length ? await db.from("profiles").select("id,full_name").in("id", ids) : { data: [], error: null };
    if (names.error) throw new MaterialAccessError(503, "Список сотрудников недоступен.");
    const users = ids.map((id: string) => ({ id, name: names.data?.find((n: any) => n.id === id)?.full_name ?? id }));
    return Response.json({ providerUsage: providerUsage.data, features: features.data, access: access.data, users, limits: limits.data, profiles: profiles.data, instructions: instructions.data,
      usage: usage.data, recent: recent.data, knowledge: knowledge.data, models,
      lovable: { keyConfigured: Boolean(providers.lovable.key), rates: lovableCatalog },
      openai: { keyConfigured: Boolean(providers.openai.key), rates: openAiCatalog } }, { headers });
  } catch (error) { return materialErrorResponse(error, headers); }
});
