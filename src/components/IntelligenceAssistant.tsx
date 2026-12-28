import { useState } from "react";
import { useLocation } from "react-router-dom";
import { Bot, Plus, Send, Loader2 } from "lucide-react";
import ReactMarkdown from "react-markdown";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { useAiChat, type IntelligenceDraft } from "@/hooks/useAiChat";
import { useCurrentOrganization } from "@/hooks/useCurrentOrganization";
import { CreateRequestDialog } from "@/components/CreateRequestDialog";

export function IntelligenceAssistant() {
  const { currentOrgId } = useCurrentOrganization();
  return currentOrgId ? <Assistant key={currentOrgId} organizationId={currentOrgId} /> : null;
}
function Assistant({ organizationId }: { organizationId: string }) {
  const { messages, drafts, isLoading, sendMessage, startNewConversation } = useAiChat();
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [draft, setDraft] = useState<IntelligenceDraft | null>(null);
  const location = useLocation();
  const send = (text: string) => {
    if (!text.trim() || isLoading) return;
    setQuestion("");
    void sendMessage(text.trim(), organizationId, { pageName: "", url: location.pathname });
  };
  return <>
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild><Button variant="ghost" size="icon" className="h-10 w-10" aria-label="Открыть CRSS Intelligence" title="CRSS Intelligence"><Bot className="h-5 w-5" /></Button></SheetTrigger>
      <SheetContent side="right" className="flex h-[100dvh] w-full flex-col gap-3 p-4 sm:max-w-lg">
        <SheetHeader className="shrink-0 pr-8 text-left">
          <SheetTitle>CRSS Intelligence</SheetTitle>
          <SheetDescription>Помощник по доступным данным организации</SheetDescription>
        </SheetHeader>
        <div className="flex items-center justify-end"><Button variant="outline" size="sm" onClick={startNewConversation} disabled={isLoading}><Plus className="mr-1 h-4 w-4" />Новый диалог</Button></div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto" aria-live="polite">
          {!messages.length && <div className="space-y-2">
            <p className="text-sm text-muted-foreground">Что нужно сделать?</p>
            {["Покажи сводку заявок", "Помоги подготовить заявку", "Найди регламент"].map(p => <Button key={p} variant="outline" className="h-auto w-full justify-start whitespace-normal py-2 text-left" onClick={() => send(p)}>{p}</Button>)}
          </div>}
          {messages.map((m, i) => <div key={i} className={m.role === "user" ? "rounded-lg bg-muted p-3" : "rounded-lg border p-3"}>
            <p className="mb-1 text-xs font-medium text-muted-foreground">{m.role === "user" ? "Вы" : "CRSS Intelligence"}</p>
            <div className="prose prose-sm max-w-none break-words text-foreground"><ReactMarkdown>{m.content}</ReactMarkdown></div>
          </div>)}
          {drafts.map((d, i) => <div key={i} className="space-y-2 rounded-lg border p-3">
            <p className="text-sm font-medium">{d.description}</p><p className="text-xs text-muted-foreground">{d.quantity} {d.unit}</p>
            {!!d.duplicates?.length && <div className="text-sm text-muted-foreground">
              <p>Возможные дубликаты</p>
              {d.duplicates.map(item => <p key={item.id}>{item.description} · {item.status}</p>)}
            </div>}
            <Button variant="outline" onClick={() => { setOpen(false); setDraft(d); }}>Проверить в форме заявки</Button>
          </div>)}
          {isLoading && <p role="status" className="flex gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" />Помощник готовит ответ…</p>}
        </div>
        <form className="flex items-end gap-2 pb-[env(safe-area-inset-bottom)]" onSubmit={e => { e.preventDefault(); send(question); }}>
          <Textarea aria-label="Вопрос помощнику" value={question} onChange={e => setQuestion(e.target.value)} maxLength={10000} placeholder="Спросите о CRM" rows={2} />
          <Button type="submit" size="icon" className="shrink-0" disabled={isLoading || !question.trim()} aria-label="Отправить"><Send className="h-4 w-4" /></Button>
        </form>
      </SheetContent>
    </Sheet>
    {draft && <CreateRequestDialog open initialData={draft} onOpenChange={value => { if (!value) setDraft(null); }}><span className="hidden" /></CreateRequestDialog>}
  </>;
}
