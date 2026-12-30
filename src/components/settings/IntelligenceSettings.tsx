import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";

const profiles = ["fast", "work", "complex"] as const;
const domains = ["executive", "procurement", "finance", "materials", "logistics", "international", "documents", "crm", "knowledge"] as const;
const labels: Record<string, string> = { fast: "Быстрый", work: "Рабочий", complex: "Сложный",
  executive: "Руководитель", procurement: "Закупки", finance: "Финансы", materials: "Материалы",
  logistics: "Логистика", international: "Международные закупки", documents: "Документы", crm: "Оператор CRM", knowledge: "База знаний" };
type Profile = { profile: typeof profiles[number]; provider: string; model: string; input_rate: string; output_rate: string; max_output_tokens: number };
type Instruction = { domain: string; version: number; content: string };
type ReportType = "logistics" | "executive";
type ReportSetting = { report_type: ReportType; max_group_id: string | null; enabled: boolean };
type Data = {
  reportSettings: ReportSetting[];
  maxGroups: Array<{id:string;group_name:string}>;
  features: Array<{domain:string;enabled:boolean}>;
  limits: null | { monthly_budget_micro_usd: number; user_budget_micro_usd: number; lovable_budget_micro_usd?: number };
  lovable?: {keyConfigured:boolean;rates:Record<string,{input:number;output:number}>};
  providerUsage?: Array<{provider:string;requests:number;charged_micro_usd:number}>;
  profiles: Array<{ profile: string; provider: string; model: string; input_micro_usd_per_million: number; output_micro_usd_per_million: number; max_output_tokens: number }>;
  instructions: Instruction[]; users: Array<{id:string;name:string}>; access: Array<{user_id:string;domain:string;allowed:boolean}>; models: Record<string, string[]>; knowledge: Array<{id:string;title:string;content:string}>;
  openai: { keyConfigured: boolean; rates: Record<string, { input: number; output: number }> };
  usage: Array<{ profile: string; requests: number; input_tokens: number; output_tokens: number; charged_micro_usd: number }>;
  recent: Array<{ id: string; profile: string; status: string; created_at: string; charged_micro_usd: number; model: string }>;
};
const dollars = (n: number) => String(n / 1_000_000);
const micros = (s: string) => {
  const n = Number(s) * 1_000_000;
  if (!s.trim() || !Number.isFinite(n) || n <= 0 || !Number.isSafeInteger(Math.round(n)) || n > 1e12)
    throw new Error("Укажите положительные суммы с точностью до 6 знаков.");
  return Math.round(n);
};
function ReportDelivery({ type, setting, groups, invoke, refresh }: {
  type: ReportType; setting?: ReportSetting; groups: Data["maxGroups"];
  invoke: (body: Record<string, unknown>) => Promise<any>; refresh: () => Promise<void>;
}) {
  const [group, setGroup] = useState(setting?.max_group_id ?? "");
  const [enabled, setEnabled] = useState(setting?.enabled ?? false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setGroup(setting?.max_group_id ?? ""); setEnabled(setting?.enabled ?? false); }, [setting?.max_group_id, setting?.enabled]);
  const dirty = group !== (setting?.max_group_id ?? "") || enabled !== (setting?.enabled ?? false);
  const run = async (test: boolean) => {
    setBusy(true); setStatus("");
    try {
      if (test) {
        await invoke({ action:"test_report_delivery", reportType:type });
        setStatus("Тест поставлен в очередь MAX. Проверьте выбранный чат.");
      } else {
        await invoke({ action:"report_delivery", reportType:type, groupId:group || null, enabled });
        await refresh(); setStatus("Настройки доставки сохранены.");
      }
    } catch (error) { setStatus(error instanceof Error ? error.message : "Не удалось выполнить действие."); }
    finally { setBusy(false); }
  };
  return <div className="space-y-2">
    <Label htmlFor={`max-report-${type}`}>{type === "logistics" ? "Логистика и критические задержки" : "Сводки руководителя"}</Label>
    <select id={`max-report-${type}`} className="h-10 w-full rounded-md border bg-background px-2 text-sm"
      value={group} onChange={e => setGroup(e.target.value)}>
      <option value="">Выберите чат MAX</option>
      {groups.map(g => <option key={g.id} value={g.id}>{g.group_name}</option>)}
    </select>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={enabled}
      disabled={!group && !enabled} onChange={e => setEnabled(e.target.checked)} /> Доставка включена</label>
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" disabled={busy || !dirty || (enabled && !group)} onClick={() => void run(false)}>Сохранить</Button>
      <Button type="button" variant="outline" disabled={busy || dirty || !setting?.enabled || !setting?.max_group_id}
        onClick={() => void run(true)}>Тестовая отправка</Button>
    </div>
    {status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}
  </div>;
}
function ExecutiveDigestHistory({ organizationId }: { organizationId: string }) {
  const [rows,setRows]=useState<Array<{local_day:string;body:string;queued_at:string}>|null>(null);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    let active=true;setRows(null);setFailed(false);
    void (async()=>{
      const {data,error}=await (supabase as any).from("ai_executive_digest_history")
        .select("local_day,body,queued_at").eq("organization_id",organizationId)
        .order("local_day",{ascending:false}).limit(30);
      if(active){if(error)setFailed(true);else setRows(data??[]);}
    })();
    return ()=>{active=false;};
  },[organizationId]);
  return <details className="rounded-md border p-3"><summary className="cursor-pointer font-medium">История сводок руководителя</summary>
    {failed?<p role="alert">История недоступна.</p>:rows===null?<p>Загрузка…</p>:!rows.length?<p className="text-sm text-muted-foreground">Сводок пока нет.</p>:
      rows.map(r=><details key={r.local_day} className="mt-2 rounded border p-2"><summary className="cursor-pointer text-sm">{r.local_day} · поставлена в очередь</summary><pre className="mt-2 whitespace-pre-wrap break-words text-xs">{r.body}</pre></details>)}
  </details>;
}
export function IntelligenceSettings({ organizationId }: { organizationId: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [lovableBudget,setLovableBudget]=useState("0");
  const [monthly, setMonthly] = useState(""); const [perUser, setPerUser] = useState("");
  const [rows, setRows] = useState<Profile[]>([]); const [domain, setDomain] = useState<string>("crm");
  const [accessUser, setAccessUser] = useState(""); const [accessDomain, setAccessDomain] = useState("crm"); const [accessAllowed, setAccessAllowed] = useState(true);
  const [knowledgeTitle, setKnowledgeTitle] = useState(""); const [knowledgeContent, setKnowledgeContent] = useState("");
  const [instruction, setInstruction] = useState(""); const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(""); const [failed, setFailed] = useState(false);
  const [testProfile, setTestProfile] = useState<typeof profiles[number]>("fast");
  const [connectionResult, setConnectionResult] = useState<{ text: string; ok: boolean } | null>(null);
  const invoke = useCallback(async (body: Record<string, unknown>) => {
    const { data, error } = await supabase.functions.invoke("ai-intelligence-settings", { body: { ...body, organizationId } });
    if (error) {
      const response = error.context;
      if (body.action === "test_openai" && response instanceof Response) {
        const payload = await response.json().catch(() => null);
        if (typeof payload?.error === "string" && payload.error.length <= 200) throw new Error(payload.error);
      }
      throw new Error("Настройки AI недоступны. Проверьте подключение и права администратора.");
    }
    return data;
  }, [organizationId]);
  const load = useCallback(async () => {
    const result = await invoke({ action: "read" }) as Data;
    setData(result);
    const firstOpenAi = result.profiles.find(p => p.provider === "openai" && profiles.includes(p.profile as typeof profiles[number]));
    if (firstOpenAi) setTestProfile(firstOpenAi.profile as typeof profiles[number]);
    setLovableBudget(dollars(result.limits?.lovable_budget_micro_usd??0));
    setMonthly(result.limits ? dollars(result.limits.monthly_budget_micro_usd) : "");
    setPerUser(result.limits ? dollars(result.limits.user_budget_micro_usd) : "");
    setRows(profiles.map(profile => {
      const row = result.profiles.find(p => p.profile === profile);
      const provider = row?.provider ?? Object.keys(result.models)[0] ?? "";
      return { profile, provider, model: row?.model ?? result.models[provider]?.[0] ?? "", input_rate: row ? dollars(row.input_micro_usd_per_million) : "",
        output_rate: row ? dollars(row.output_micro_usd_per_million) : "", max_output_tokens: row?.max_output_tokens ?? 2048 };
    }));
  }, [invoke]);
  useEffect(() => { let live = true; setData(null); setMessage("");
    load().catch(() => { if (live) { setFailed(true); setMessage("Не удалось загрузить настройки AI."); } });
    return () => { live = false; };
  }, [load]);
  const run = async (action: () => Promise<void>) => {
    setBusy(true); setMessage(""); setFailed(false);
    try { await action(); setMessage("Настройки сохранены."); }
    catch (error) { setFailed(true); setMessage(error instanceof Error ? error.message : "Не удалось сохранить."); }
    finally { setBusy(false); }
  };
  const change = (index: number, patch: Partial<Profile>) => setRows(old => old.map((r, i) => i === index ? { ...r, ...patch } : r));
  const openAiRates = (model: string) => {
    const rate = data?.openai?.rates[model];
    return rate ? { input_rate: dollars(rate.input), output_rate: dollars(rate.output) } : {};
  };
  const savedOpenAi = data?.profiles.filter(p => p.provider === "openai") ?? [];
  const current = data?.instructions.find(i => i.domain === domain);
  return <div className="space-y-6">
    {message && <p role={failed ? "alert" : "status"} className={failed ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{message}</p>}
    {!data ? failed ? <Button variant="outline" onClick={() => { setFailed(false); setMessage(""); void load().catch(() => { setFailed(true); setMessage("Не удалось загрузить настройки AI."); }); }}>Повторить загрузку</Button> : <p className="text-sm text-muted-foreground">Загрузка настроек AI…</p> : <>
      <section className="space-y-3 rounded-lg border p-3">
        <h3 className="font-semibold">Доставка сводок в MAX</h3>
        <p className="text-sm text-muted-foreground">Логистическая сводка отправляется в 07:30 по Якутску. Выберите зарегистрированный чат MAX.</p>
        <p className="text-sm text-muted-foreground">При включённой сводке руководителя логистика входит в неё. Отдельная логистическая сводка не отправляется.</p>
        <ExecutiveDigestHistory organizationId={organizationId}/>
        {(["logistics","executive"] as const).map(type => <ReportDelivery key={type} type={type}
          setting={data.reportSettings?.find(s => s.report_type === type)} groups={data.maxGroups ?? []}
          invoke={invoke} refresh={async () => {
            const result = await invoke({ action:"read" }) as Data;
            setData(old => old ? { ...old, reportSettings:result.reportSettings, maxGroups:result.maxGroups } : old);
          }} />)}
        {!data.maxGroups?.length && <p className="text-sm text-muted-foreground">Сначала зарегистрируйте чат в настройках интеграции MAX.</p>}
      </section>
      <section className="space-y-3 rounded-lg border p-3">
        <h3 className="font-semibold">Подключение OpenAI</h3>
        <p className="text-sm text-muted-foreground">Серверный ключ {data.openai?.keyConfigured ? "настроен." : "не настроен. Добавьте OPENAI_API_KEY в Secrets проекта Lovable Cloud / Supabase."} Ключ в CRM не вводится.</p>
        <p className="text-sm text-muted-foreground">Проверка использует сохранённый профиль и учитывается в бюджете AI.</p>
        <Label htmlFor="openai-test-profile" className="block">Сохранённый профиль</Label>
        <select id="openai-test-profile" className="h-10 w-full rounded-md border bg-background px-2 text-sm sm:w-auto" value={testProfile}
          onChange={e => { setTestProfile(e.target.value as typeof testProfile); setConnectionResult(null); }}>
          {profiles.map(p => <option key={p} value={p} disabled={!savedOpenAi.some(s => s.profile === p)}>{labels[p]}</option>)}
        </select>
        <Button type="button" variant="outline" disabled={busy || !data.openai?.keyConfigured || !savedOpenAi.some(p => p.profile === testProfile)}
          onClick={async () => {
            setBusy(true); setConnectionResult(null);
            try {
              const result = await invoke({ action: "test_openai", profile: testProfile });
              setConnectionResult({ ok: true, text: `Подключение проверено · ${result.model}.` });
            } catch (error) {
              setConnectionResult({ ok: false, text: error instanceof Error ? error.message : "Проверка подключения не выполнена." });
            } finally {
              // Refresh usage without replacing unsaved profile or budget edits.
              try {
                const refreshed = await invoke({ action: "read" }) as Data;
                setData(old => old ? { ...old, usage: refreshed.usage, recent: refreshed.recent } : old);
              } catch { /* Preserve the connection result when journal refresh fails. */ }
              setBusy(false);
            }
          }}>Проверить подключение</Button>
        {connectionResult && <p role={connectionResult.ok ? "status" : "alert"} className={connectionResult.ok ? "text-sm" : "text-sm text-destructive"}>{connectionResult.text}</p>}
      </section>
      <form className="space-y-4" onSubmit={e => { e.preventDefault(); void run(async () => {
        await invoke({ action: "configure", monthly: micros(monthly), perUser: micros(perUser), lovableBudget: lovableBudget.trim()==="0"?0:micros(lovableBudget),
          profiles: rows.map(r => ({ ...r, input_rate: micros(r.input_rate), output_rate: micros(r.output_rate) })) });
        await load();
      }); }}>
        <h3 className="font-semibold">Бюджет и модели</h3>
        <p className="text-sm text-muted-foreground">Лимиты организации и сотрудника относятся к OpenAI. Для Lovable AI задайте отдельный предел. Ноль отключает платные запросы.</p>
        <div className="space-y-1"><Label htmlFor="lovable-budget">Лимит Lovable AI, USD/месяц</Label>
          <Input id="lovable-budget" type="number" min="0" step="0.000001" required value={lovableBudget} onChange={e=>setLovableBudget(e.target.value)}/></div>
        <p className="text-sm text-muted-foreground">Lovable AI · {data.lovable?.keyConfigured?"серверный доступ настроен":"серверный доступ не настроен"}</p>
        {data.providerUsage?.map(u=><p key={u.provider} className="text-sm">{u.provider} · {u.requests} запросов · ${(u.charged_micro_usd/1e6).toFixed(4)} (расчёт)</p>)}
        <Button type="button" variant="outline" disabled={!data.lovable?.keyConfigured||!data.models.lovable?.length||!data.models.openai?.length}
          onClick={()=>{const model=data.models.lovable[0],rate=data.lovable!.rates[model]; if(!rate)return;
            setRows(old=>old.map(r=>r.profile==="complex"?{...r,provider:"openai",model:data.models.openai.includes(r.model)?r.model:data.models.openai[0],...openAiRates(data.models.openai.includes(r.model)?r.model:data.models.openai[0])}:
              {...r,provider:"lovable",model,input_rate:dollars(rate.input),output_rate:dollars(rate.output)}));}}>
          Выбрать гибридные профили
        </Button>
        <p className="text-sm text-muted-foreground">Расходы учитываются в долларах США. Тарифы вводятся за миллион токенов.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1"><Label htmlFor="ai-monthly">Бюджет организации, USD/месяц</Label><Input id="ai-monthly" type="number" min="0.000001" step="0.000001" required value={monthly} onChange={e => setMonthly(e.target.value)} /></div>
          <div className="space-y-1"><Label htmlFor="ai-user">Бюджет сотрудника, USD/месяц</Label><Input id="ai-user" type="number" min="0.000001" step="0.000001" required value={perUser} onChange={e => setPerUser(e.target.value)} /></div>
        </div>
        {!Object.keys(data.models).length && <p role="alert" className="text-sm text-destructive">Список разрешённых моделей не настроен на сервере.</p>}
        {rows.map((r, i) => <fieldset key={r.profile} className="rounded-lg border p-3">
          <legend className="px-1 text-sm font-medium">{labels[r.profile]}</legend>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1"><Label htmlFor={`provider-${i}`}>Провайдер</Label>
              <select id={`provider-${i}`} className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={r.provider} onChange={e => {
                const provider = e.target.value, model = data.models[provider]?.[0] ?? "";
                change(i, { provider, model, ...(provider === "openai" ? openAiRates(model) : data.lovable?.rates[model] ? {input_rate:dollars(data.lovable.rates[model].input),output_rate:dollars(data.lovable.rates[model].output)} : { input_rate: "", output_rate: "" }) });
              }}>
                <option value="">Выберите</option>{Object.keys(data.models).map(p => <option key={p} value={p}>{p}</option>)}
              </select></div>
            <div className="space-y-1"><Label htmlFor={`model-${i}`}>Модель</Label>
              <select id={`model-${i}`} className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={r.model} onChange={e => change(i, { model: e.target.value, ...(r.provider === "openai" ? openAiRates(e.target.value) : data.lovable?.rates[e.target.value] ? {input_rate:dollars(data.lovable.rates[e.target.value].input),output_rate:dollars(data.lovable.rates[e.target.value].output)} : {}) })}>
                <option value="">Выберите модель</option>{(data.models[r.provider] ?? []).map(m => <option key={m} value={m}>{m}</option>)}
              </select></div>
            {(["input_rate", "output_rate"] as const).map(key => <div key={key} className="space-y-1">
              <Label htmlFor={`${key}-${i}`}>{key === "input_rate" ? "Вход, USD" : "Выход, USD"}</Label>
              <Input id={`${key}-${i}`} type="number" min="0.000001" step="0.000001" required readOnly={r.provider === "openai"||r.provider==="lovable"} value={r[key]} onChange={e => change(i, { [key]: e.target.value })} />
            </div>)}
            <div className="space-y-1"><Label htmlFor={`tokens-${i}`}>Лимит ответа</Label><Input id={`tokens-${i}`} type="number" min={2048} max={16000} value={r.max_output_tokens} onChange={e => change(i, { max_output_tokens: Number(e.target.value) })} /></div>
          </div>
        </fieldset>)}
        <Button type="submit" disabled={busy || !Object.keys(data.models).length}>Сохранить бюджет и модели</Button>
      </form>
      <section className="space-y-3">
        <h3 className="font-semibold">Инструкции</h3>
        <Label htmlFor="ai-domain">Профиль</Label>
        <select id="ai-domain" className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={domain} onChange={e => { setDomain(e.target.value); setInstruction(""); }}>
          {domains.map(d => <option key={d} value={d}>{labels[d]}</option>)}
        </select>
        <p className="text-sm text-muted-foreground">Текущая версия {current?.version ?? "по умолчанию"}. Новая версия сохраняется отдельно.</p>
        <Textarea aria-label="Новая инструкция" placeholder="Текст инструкции" maxLength={8000} value={instruction} onChange={e => setInstruction(e.target.value)} />
        <Button disabled={busy || !instruction.trim()} onClick={() => void run(async () => {
          await invoke({ action: "instruction", domain, content: instruction }); setInstruction(""); await load();
        })}>Сохранить новую версию</Button>
        {data.instructions.filter(i => i.domain === domain).map(i => <div key={i.version} className="flex items-center justify-between gap-2 text-sm">
          <span>Версия {i.version}</span><Button variant="outline" size="sm" onClick={() => setInstruction(i.content)}>Загрузить в редактор</Button>
        </div>)}
      </section>
      <section className="space-y-3">
        <h3 className="font-semibold">Функции организации</h3>
        {domains.map(d=><label key={d} className="flex items-center gap-2 text-sm">
          <input type="checkbox" disabled={busy} checked={data.features.find(f=>f.domain===d)?.enabled??true}
            onChange={e=>{const enabled=e.target.checked; void run(async()=>{
              await invoke({action:"feature",domain:d,enabled}); await load();
            });}}/>
          {labels[d]}
        </label>)}
      </section>
      <section className="space-y-3">
        <h3 className="font-semibold">Доступ сотрудников</h3>
        <p className="text-sm text-muted-foreground">Сотруднику нужны права AI-помощника и соответствующего раздела CRM. Здесь можно дополнительно ограничить специализации.</p>
        <Label htmlFor="access-user">Сотрудник</Label>
        <select id="access-user" className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={accessUser} onChange={e => setAccessUser(e.target.value)}>
          <option value="">Выберите сотрудника</option>{data.users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
        <Label htmlFor="access-domain">Специализация</Label>
        <select id="access-domain" className="h-10 w-full rounded-md border bg-background px-2 text-sm" value={accessDomain} onChange={e => setAccessDomain(e.target.value)}>
          {domains.map(d => <option key={d} value={d}>{labels[d]}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={accessAllowed} onChange={e => setAccessAllowed(e.target.checked)} />Разрешить использование</label>
        <Button disabled={busy || !accessUser} onClick={() => void run(async () => {
          await invoke({ action: "access", userId: accessUser, domain: accessDomain, allowed: accessAllowed }); await load();
        })}>Сохранить доступ</Button>
        {data.access.map(a => <p key={a.user_id + a.domain} className="text-sm">{data.users.find(u => u.id === a.user_id)?.name ?? a.user_id} · {labels[a.domain]} · {a.allowed ? "Разрешено" : "Запрещено"}</p>)}
      </section>
      <section className="space-y-3">
        <h3 className="font-semibold">База знаний</h3>
        <Input aria-label="Название материала" placeholder="Название материала" maxLength={200} value={knowledgeTitle} onChange={e => setKnowledgeTitle(e.target.value)} />
        <Textarea aria-label="Содержание материала" placeholder="Текст регламента или инструкции" maxLength={30000} value={knowledgeContent} onChange={e => setKnowledgeContent(e.target.value)} />
        <Button disabled={busy || !knowledgeTitle.trim() || !knowledgeContent.trim()} onClick={() => void run(async () => {
          await invoke({ action: "knowledge", title: knowledgeTitle, content: knowledgeContent });
          setKnowledgeTitle(""); setKnowledgeContent(""); await load();
        })}>Опубликовать материал для организации</Button>
        {data.knowledge.map(k => <details key={k.id}><summary className="cursor-pointer text-sm">{k.title}</summary><p className="whitespace-pre-wrap text-sm">{k.content}</p></details>)}
      </section>
      <section className="space-y-2">
        <h3 className="font-semibold">Расходы за текущий месяц UTC</h3>
        {data.usage.length ? data.usage.map(u => <p key={u.profile} className="text-sm">{labels[u.profile] ?? u.profile} · {u.requests} запросов · {dollars(Number(u.charged_micro_usd))} USD</p>) : <p className="text-sm text-muted-foreground">Запросов пока нет.</p>}
        <details><summary className="cursor-pointer text-sm">Последние обращения</summary>
          {data.recent.map(r => <p key={r.id} className="break-words py-1 text-xs">{r.created_at} · {r.model} · {r.status} · {dollars(Number(r.charged_micro_usd))} USD</p>)}
        </details>
      </section>
    </>}
  </div>;
}
