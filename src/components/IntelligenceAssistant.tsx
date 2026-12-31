import { ProcurementWorkQueue } from "./ProcurementWorkQueue";
import { ProcurementAgentPanel, ProcurementRequestPicker } from "./ProcurementAgentPanel";
import { ProcurementVoiceInput } from "./ProcurementVoiceInput";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useLocation, useNavigate } from "react-router-dom";
import { intelligenceRequestIds, intelligenceRequestPath } from "@/lib/intelligenceRequests";
import { Bot, Plus, Send, Loader2 } from "lucide-react";
import ReactMarkdown from "react-markdown";
import { Button } from "@/components/ui/button";

import { Textarea } from "@/components/ui/textarea";
import { useAiChat, type IntelligenceDraft } from "@/hooks/useAiChat";
import { useCurrentOrganization } from "@/hooks/useCurrentOrganization";
import { CreateRequestDialog } from "@/components/CreateRequestDialog";

export function IntelligenceAssistant() {
  const { currentOrgId } = useCurrentOrganization();
  return currentOrgId ? <Assistant key={currentOrgId} organizationId={currentOrgId} /> : null;
}
function Assistant({ organizationId }: { organizationId: string }) {
  const { messages, drafts, isLoading, sendMessage, startNewConversation, loadConversation, conversationId } = useAiChat();
  const history = useQuery({ queryKey: ["intelligence-history", organizationId, conversationId, messages.length], queryFn: async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return [];
    const { data, error } = await supabase.from("ai_conversations").select("id,title,updated_at")
      .eq("organization_id", organizationId).eq("user_id", user.id).is("request_id", null).order("updated_at", { ascending: false }).limit(30);
    if (error) throw error;
    return data;
  } });
  const [question, setQuestion] = useState("");
  const [draft, setDraft] = useState<IntelligenceDraft | null>(null);
  const location = useLocation();
  const [picking,setPicking] = useState(false);
  const navigate = useNavigate();
  const requestIds = intelligenceRequestIds(location.search, location.state?.requestIds);
  const selected = useQuery({ queryKey: ["intelligence-selected-requests", organizationId, requestIds.join(",")],
    enabled: requestIds.length > 0, queryFn: async () => {
      const { data, error } = await supabase.from("requests").select("id,description,status")
        .eq("organization_id", organizationId).in("id", requestIds);
      if (error) throw error;
      return data ?? [];
    }
  });
  const send = (text: string) => {
    if (!text.trim() || isLoading) return;
    if (/отработ|где купить|найди.*постав|подбери.*аналог|проверь.*покуп|запрос.*кп/iu.test(text)) {
      if (!requestIds.length) { setPicking(true); return; }
    }
    const typed = text === question;
    if (typed) setQuestion("");
    void sendMessage(text.trim(), organizationId, { pageName: "", url: location.pathname, requestIds })
      .then(ok => { if (!ok) setQuestion(current => current || text); });
  };
  return <>
    <section className="mx-auto flex min-h-[65dvh] max-w-4xl flex-col gap-4 rounded-xl border bg-card p-4 sm:p-6">
        <header className="space-y-1">
          <h1 className="flex items-center gap-2 text-2xl font-semibold"><Bot className="h-5 w-5 text-primary" />AI-помощник</h1>
          <p className="text-sm text-muted-foreground">Помощник по доступным данным организации</p>
        </header>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <select aria-label="История диалогов" className="min-w-0 rounded-md border bg-background p-2 text-sm"
            disabled={isLoading} value={conversationId || ""} onChange={e => { if (e.target.value) void loadConversation(e.target.value); else startNewConversation(); }}>
            <option value="">История диалогов</option>
            {history.data?.map(c => <option key={c.id} value={c.id}>{/^Заявка\s+\d/i.test(c.title) ? "Обсуждение заявки" : c.title}</option>)}
          </select><Button variant="outline" size="sm" onClick={startNewConversation} disabled={isLoading}><Plus className="mr-1 h-4 w-4" />Новый диалог</Button></div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto" aria-live="polite">
          <section className="space-y-2 rounded-lg border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Заявки для работы</h2>
              <Button type="button" variant="outline" size="sm" onClick={()=>setPicking(!picking)}>
                {picking ? "Закрыть выбор" : requestIds.length ? "Изменить выбор" : "Найти и выбрать заявки"}
              </Button>
            </div>
            {picking && <ProcurementRequestPicker organizationId={organizationId} initialIds={requestIds}
              onSelect={ids=>{navigate(intelligenceRequestPath(ids), { replace: true });setPicking(false);}} />}
            {!requestIds.length && !picking && <p className="text-sm text-muted-foreground">Выберите заявки из списка или откройте помощника из карточки.</p>}
            {!!requestIds.length && selected.isLoading && <p className="text-sm">Загрузка заявок…</p>}
            {selected.isError && <p role="alert" className="text-sm text-destructive">Не удалось загрузить выбранные заявки.</p>}
            {selected.data && <>
              <ul className="space-y-1 text-sm">{requestIds.map(id => {
                const row = selected.data.find(r=>r.id===id);
                return <li key={id} className="break-words">{row ? row.description : "Заявка недоступна"}</li>;
              })}</ul>
            </>}
          </section>
          <ProcurementWorkQueue organizationId={organizationId} />
          {!!requestIds.length && <ProcurementAgentPanel key={requestIds.join(",")} organizationId={organizationId} requestIds={requestIds} />}
          {!!requestIds.length && <div className="space-y-2 rounded-lg border p-3">
            <p className="text-sm font-medium">Выбрано заявок: {requestIds.length}</p>
            <div className="flex flex-wrap gap-2">{["Проанализируй выбранные заявки", "Найди возможные дубликаты", "Проверь просрочки и проблемы", "Проверь полноту данных", "Предложи дальнейшие действия"].map(p =>
              <Button key={p} type="button" variant="outline" size="sm" disabled={isLoading} onClick={() => send(p)}>{p}</Button>)}</div>
          </div>}
          {!messages.length && <div className="space-y-2">
            <p className="text-sm text-muted-foreground">Что нужно сделать?</p>
            {["Покажи сводку заявок", "Помоги подготовить заявку", "Найди регламент"].map(p => <Button key={p} variant="outline" className="h-auto w-full justify-start whitespace-normal py-2 text-left" onClick={() => send(p)}>{p}</Button>)}
          </div>}
          {messages.map((m, i) => <div key={i} className={m.role === "user" ? "rounded-lg bg-muted p-3" : "rounded-lg border p-3"}>
            <p className="mb-1 text-xs font-medium text-muted-foreground">{m.role === "user" ? "Вы" : "CRSS Intelligence"}</p>
            <div className="prose prose-sm max-w-none break-words text-foreground"><ReactMarkdown>{m.content}</ReactMarkdown></div>
            {m.role === "assistant" && i === messages.length - 1 && <Button type="button" variant="outline" size="sm" className="mt-2"
              disabled={isLoading} onClick={()=>void sendMessage("Углуби предыдущий ответ, используя исходный вопрос и доступные источники.",organizationId,
                {pageName:"",url:location.pathname,requestIds},true)}>Углубить через OpenAI</Button>}
          </div>)}
          {drafts.map((d, i) => <div key={i} className="space-y-2 rounded-lg border p-3">
            <p className="text-sm font-medium">{d.description}</p><p className="text-xs text-muted-foreground">{d.quantity} {d.unit}</p>
            {!!d.duplicates?.length && <div className="text-sm text-muted-foreground">
              <p>Возможные дубликаты</p>
              {d.duplicates.map(item => <p key={item.id}>{item.description} · {item.status}</p>)}
            </div>}
            <Button variant="outline" onClick={() => { setDraft(d); }}>Проверить в форме заявки</Button>
          </div>)}
          {isLoading && <p role="status" className="flex gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" />Помощник готовит ответ…</p>}
        </div>
        <ProcurementVoiceInput organizationId={organizationId} onText={value=>setQuestion(old=>(old+"\n"+value).trim().slice(0,10000))} />
        <form className="flex items-end gap-2 pb-[env(safe-area-inset-bottom)]" onSubmit={e => { e.preventDefault(); send(question); }}>
          <Textarea aria-label="Вопрос помощнику" value={question} onChange={e => setQuestion(e.target.value)} maxLength={10000} placeholder="Спросите о CRM" rows={2} />
          <Button type="submit" size="icon" className="shrink-0" disabled={isLoading || !question.trim()} aria-label="Отправить"><Send className="h-4 w-4" /></Button>
        </form>
    </section>
    {draft && <CreateRequestDialog open initialData={draft} onOpenChange={value => { if (!value) setDraft(null); }}><span className="hidden" /></CreateRequestDialog>}
  </>;
}
