import { createClient } from "npm:@supabase/supabase-js@2";
import { intelligenceClaude, IntelligenceGatewayError } from "../_shared/intelligenceGateway.ts";
import { intelligenceProviders } from "../_shared/intelligenceProviders.ts";
import { materialUserClient } from "../_shared/materialStatementAuth.ts";
import { requireAiOrganization } from "../_shared/aiOrganizationAccess.ts";
import { MaterialAccessError, materialErrorResponse } from "../_shared/materialStatementAccess.ts";
import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { type, organizationId, period } = await req.json();

    if (!type || !organizationId) {
      return new Response(
        JSON.stringify({ error: 'Type and organizationId are required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { db: supabaseClient, userId } = await materialUserClient(req);
    await requireAiOrganization(supabaseClient, userId, organizationId, "analytics.dashboard");

    // Получаем заявки за последние 12 месяцев
    const twelveMonthsAgo = new Date();
    twelveMonthsAgo.setMonth(twelveMonthsAgo.getMonth() - 12);

    const requests: Array<{status: string; priority: string | null; created_at: string; delivery_date: string | null}> = [];
    for (let offset = 0; offset < 10000; offset += 1000) {
      const { data, error } = await supabaseClient.from('requests')
        .select('status,priority,created_at,delivery_date').eq('organization_id', organizationId)
        .gte('created_at', twelveMonthsAgo.toISOString()).order('id').range(offset, offset + 999);
      if (error) throw error;
      requests.push(...(data ?? []));
      if ((data?.length ?? 0) < 1000) break;
      if (offset === 9000) throw new MaterialAccessError(422, "Слишком много заявок. Уточните период.");
    }

    const LOVABLE_API_KEY = Deno.env.get('LOVABLE_API_KEY');
    const gatewayEnabled = Deno.env.get('CRSS_INTELLIGENCE_GATEWAY_ENABLED') === 'true';
    if (!gatewayEnabled && !LOVABLE_API_KEY) {
      throw new Error('LOVABLE_API_KEY is not configured');
    }

    let systemPrompt = '';
    let userPrompt = '';

    // Подготовка данных для анализа
    const requestsSummary = {
      total: requests?.length || 0,
      byStatus: {} as Record<string, number>,
      byPriority: {} as Record<string, number>,
      byMonth: {} as Record<string, number>,
      avgCompletionDays: 0,
      completedCount: 0,
    };

    requests?.forEach(r => {
      // По статусам
      requestsSummary.byStatus[r.status] = (requestsSummary.byStatus[r.status] || 0) + 1;

      // По приоритетам
      if (r.priority) {
        requestsSummary.byPriority[r.priority] = (requestsSummary.byPriority[r.priority] || 0) + 1;
      }

      // По месяцам
      const month = r.created_at?.substring(0, 7);
      if (month) {
        requestsSummary.byMonth[month] = (requestsSummary.byMonth[month] || 0) + 1;
      }

      // Среднее время выполнения
      if (r.status === 'Доставлено' && r.delivery_date && r.created_at) {
        const created = new Date(r.created_at);
        const delivered = new Date(r.delivery_date);
        const days = Math.ceil((delivered.getTime() - created.getTime()) / (1000 * 60 * 60 * 24));
        if (days > 0 && days < 365) {
          requestsSummary.avgCompletionDays += days;
          requestsSummary.completedCount++;
        }
      }
    });

    if (requestsSummary.completedCount > 0) {
      requestsSummary.avgCompletionDays = Math.round(requestsSummary.avgCompletionDays / requestsSummary.completedCount);
    }

    const dataContext = JSON.stringify(requestsSummary, null, 2);

    switch (type) {
      case 'deadline-prediction':
        systemPrompt = `Ты - аналитик, который прогнозирует сроки выполнения заявок на основе исторических данных.
Проанализируй статистику и дай прогноз для новых заявок разных приоритетов.
Ответ должен быть на русском языке.`;
        userPrompt = `Статистика заявок за последние 12 месяцев:\n${dataContext}\n\nДай прогноз сроков выполнения для заявок с разным приоритетом.`;
        break;

      case 'report-generation':
        systemPrompt = `Ты - аналитик, который создаёт отчёты по заявкам.
Создай ${period === 'weekly' ? 'еженедельный' : 'ежемесячный'} отчёт на основе предоставленных данных.
Отчёт должен включать: общую статистику, тренды, проблемные области и рекомендации.
Ответ должен быть на русском языке в формате markdown.`;
        userPrompt = `Статистика заявок:\n${dataContext}\n\nСоздай ${period === 'weekly' ? 'еженедельный' : 'ежемесячный'} отчёт.`;
        break;

      case 'predictive-analytics':
        systemPrompt = `Ты - аналитик, который прогнозирует нагрузку и потребность в ресурсах.
На основе исторических данных спрогнозируй:
1. Ожидаемое количество заявок на следующий месяц
2. Пиковые периоды нагрузки
3. Рекомендации по распределению ресурсов
Ответ должен быть на русском языке.`;
        userPrompt = `Статистика заявок за последние 12 месяцев:\n${dataContext}\n\nСделай предиктивный анализ.`;
        break;

      default:
        return new Response(
          JSON.stringify({ error: 'Invalid analysis type' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
    }

    let content: string;
    if (gatewayEnabled) {
      const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
      if (!serviceKey) throw new MaterialAccessError(503, "Шлюз AI недоступен.");
      const ledger = createClient(Deno.env.get("SUPABASE_URL") ?? "", serviceKey);
      const result = await intelligenceClaude({
        ledger, organizationId, userId, profile: "fast", domain: "executive",
        providers: intelligenceProviders(name => Deno.env.get(name)),
        body: { system: systemPrompt, messages: [{ role: "user", content: userPrompt }] },
      });
      content = result.content?.filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n") || "Не удалось получить анализ";
    } else {
      const response = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${LOVABLE_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'google/gemini-2.5-flash',
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt }
          ],
        }),
      });

      if (!response.ok) {
        if (response.status === 429) {
          return new Response(
            JSON.stringify({ error: 'Превышен лимит запросов. Попробуйте позже.' }),
            { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
        if (response.status === 402) {
          return new Response(
            JSON.stringify({ error: 'Требуется пополнение баланса.' }),
            { status: 402, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
        throw new Error('AI gateway error');
      }

      const data = await response.json();

      content = data.choices?.[0]?.message?.content || "Не удалось получить анализ";
    }

    return new Response(
      JSON.stringify({ analysis: content, stats: requestsSummary }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    if (error instanceof IntelligenceGatewayError) return Response.json({ error: error.message }, { status: error.status, headers: corsHeaders });
    if (error instanceof MaterialAccessError) return materialErrorResponse(error, corsHeaders);
    console.error('Error in ai-analytics function:', error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
