import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import ReactMarkdown from "react-markdown";
import { ArrowLeft, Copy, Send, Loader2 } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { ContractorSelect } from "@/components/ContractorSelect";

import { invalidatePlannerTaskQueries } from "@/hooks/usePlannerTasks";
import { Input } from "@/components/ui/input";
import { extractStoragePath } from "@/lib/storageUrl";
import { useUserPermissions } from "@/hooks/useUserPermissions";
import { usePlannerMembers } from "@/hooks/useOrgMembers";
import { getFunctionErrorMessage } from "@/lib/functionError";
import { type TaskProposal, type AssistantReply } from "@/lib/claudeRequestAssistant";

export function ClaudeTaskProposal({ proposal }: { proposal: TaskProposal }) {
 const qc=useQueryClient(); const {data:members=[]}=usePlannerMembers();
 const {hasPermission}=useUserPermissions();
 const [created,setCreated]=useState(false), [busy,setBusy]=useState(false), [editing,setEditing]=useState(false);
 const [draft,setDraft]=useState(proposal), [error,setError]=useState("");
 const name=members.find(m=>m.user_id===draft.assignee_id)?.full_name ?? "не назначен";
 const confirm=async()=>{
   if(!hasPermission("ai.confirm")||!proposal.proposal_id||!proposal.proposal_hash||busy||created)return;
   setBusy(true);setError("");
   try {
     const {error}=await (supabase as any).rpc("confirm_intelligence_task",{p_id:proposal.proposal_id,p_hash:proposal.proposal_hash,p_patch:{
       title:draft.title,description:draft.description,assignee_id:draft.assignee_id,due_date:draft.due_date,priority:draft.priority
     }});
     if(error)throw error;
     setCreated(true);setEditing(false);invalidatePlannerTaskQueries(qc);
   } catch {setError("Не удалось создать задачу. Проверьте права и актуальность заявки.");}
   finally {setBusy(false);}
 };
 return <div className="space-y-2 rounded-md border border-border p-3">
   <p className="break-words text-sm font-medium">Предложение задачи: {draft.title}</p>
   <p className="text-xs text-muted-foreground">{name} · срок {draft.due_date??"не указан"}</p>
   {editing&&<div className="space-y-2">
     <Input aria-label="Название задачи" value={draft.title} maxLength={255} onChange={e=>setDraft({...draft,title:e.target.value})}/>
     <Textarea aria-label="Описание задачи" value={draft.description} maxLength={5000} onChange={e=>setDraft({...draft,description:e.target.value})}/>
     <select aria-label="Исполнитель" className="w-full rounded border bg-background p-2" value={draft.assignee_id??""}
       onChange={e=>setDraft({...draft,assignee_id:e.target.value||null})}><option value="">Не назначен</option>
       {members.map(m=><option key={m.user_id} value={m.user_id}>{m.full_name}</option>)}</select>
     <Input aria-label="Срок" type="date" value={draft.due_date??""} onChange={e=>setDraft({...draft,due_date:e.target.value||null})}/>
     <select aria-label="Приоритет" className="w-full rounded border bg-background p-2" value={draft.priority}
       onChange={e=>setDraft({...draft,priority:e.target.value as TaskProposal["priority"]})}>
       {["low","medium","high","urgent","critical"].map(p=><option key={p} value={p}>{p}</option>)}</select>
   </div>}
   {!proposal.proposal_id&&<p className="text-xs text-muted-foreground">Сформируйте новое предложение для подтверждения.</p>}
   <div className="flex flex-wrap gap-2"><Button type="button" disabled={!proposal.proposal_id||!proposal.proposal_hash||created||busy||!draft.title.trim()} onClick={()=>void confirm()}>{created?"Создана":"Подтвердить создание"}</Button>
   <Button type="button" variant="outline" disabled={created||busy||!proposal.proposal_id} onClick={()=>setEditing(v=>!v)}>{editing?"Готово":"Изменить"}</Button></div>
   {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
 </div>;
}
function parseReply(content: string): Partial<AssistantReply> {
 try {const parsed=JSON.parse(content);if(typeof parsed.text==="string")return parsed;}catch{}
 return {text:content,proposals:[]};
}
export function ClaudeRequestAssistant({requestId,organizationId,onBack,documentUrls=[]}: {requestId:string;organizationId:string;onBack:()=>void;documentUrls?:string[]}) {
 const qc=useQueryClient();const [question,setQuestion]=useState("");const [pending,setPending]=useState(false);const [error,setError]=useState("");const [letter,setLetter]=useState(false);const [letterType,setLetterType]=useState("quote");const [supplier,setSupplier]=useState("");
 const [invoiceOpen,setInvoiceOpen]=useState(false), [invoicePath,setInvoicePath]=useState("");
 const [offerId,setOfferId]=useState(""), [comparable,setComparable]=useState(false);
 const offers=useQuery({queryKey:["invoice-check-offers",organizationId,requestId],enabled:invoiceOpen,queryFn:async()=>{
   const {data,error}=await supabase.from("requests").select("commercial_offers").eq("id",requestId).eq("organization_id",organizationId).maybeSingle();
   if(error)throw error;
   return (Array.isArray(data?.commercial_offers)?data.commercial_offers:[]).flatMap((o:any)=>
     typeof o?.id==="string"&&typeof o?.supplier==="string"&&typeof o?.total==="number"&&typeof o?.currency==="string"
       ? [{id:o.id,label:o.supplier+" · "+o.total+" "+o.currency}] : []);
 }});
 const [invoiceResult,setInvoiceResult]=useState<{status:string;gross:string|null;warnings:string[];errors:string[];duplicateCount:number;duplicatesChecked:boolean;cached:boolean;bankStatus?:string;comparison?:{status:string;reason?:string|null;arithmetic_gross?:string;commercial_gross?:string;overall_gross?:string;lines?:Array<{name:string;quantity:string;invoice_net:string;offer_net:string;difference_net:string;difference_gross:string}>}}|null>(null);
 const invoiceFiles=documentUrls.flatMap(url=>{const p=extractStoragePath(url);return p && ["request-documents","request-photos"].includes(p.bucket) && /\.(pdf|png|jpe?g|webp)$/i.test(p.path) ? [{path:p.bucket+"/"+p.path,name:p.path.split("/").at(-1)||"Счёт"}] : [];});
 const validateInvoice=async()=>{
  if(!invoicePath||pending)return;setPending(true);setError("");setInvoiceResult(null);
  try{
   const {data,error}=await supabase.functions.invoke("ai-validate-invoice",{body:{requestId,filePath:invoicePath,offerId:offerId||undefined,comparableConfirmed:comparable}});
   if(error||!data?.validation)throw new Error("Не удалось проверить счёт.");
   const v=data.validation;
   setInvoiceResult({status:v.arithmetic_status,gross:v.calculated?.gross??null,warnings:v.warnings??[],errors:v.errors??[],duplicateCount:(data.duplicates?.sources?.length??0)+(data.duplicates?.identitySources?.length??0),duplicatesChecked:data.duplicates?.checked===true,cached:data.cached===true,bankStatus:data.bankCheck?.status,comparison:data.offerComparison??undefined});
  }catch(e){setError(e instanceof Error?e.message:"Не удалось проверить счёт.");}
  finally{setPending(false);}
 };
 const history=useQuery({queryKey:["claude-request-history",requestId],queryFn:async()=>{
  const {data:{user}}=await supabase.auth.getUser();if(!user)throw new Error("Войдите в CRSS");
  const {data:conversation,error}=await supabase.from("ai_conversations").select("id").eq("organization_id",organizationId).eq("user_id",user.id).eq("request_id",requestId).order("created_at",{ascending:false}).limit(1).maybeSingle();if(error)throw error;
  if(!conversation)return {conversationId:undefined,messages:[]};
  const {data,error:messageError}=await supabase.from("ai_messages").select("id,role,content").eq("conversation_id",conversation.id).order("created_at",{ascending:false}).limit(50);if(messageError)throw messageError;
  return {conversationId:conversation.id,messages:(data??[]).reverse()};
 }});
 const suppliers=useQuery({queryKey:["claude-suppliers",organizationId],enabled:letter,queryFn:async()=>{const all:{id:string;name:string}[]=[];for(let start=0;;start+=1000){const{data,error}=await supabase.from("suppliers").select("id,name").eq("organization_id",organizationId).order("name").range(start,start+999);if(error)throw error;all.push(...data);if(data.length<1000)return all;}}});
 const waitingForChat = pending || history.isLoading;
 const send=async(action:"summary"|"supplier_letter"|"next_step"|"chat", preset?:string)=>{
  if(waitingForChat)return;setPending(true);setError("");
  try{const selected=suppliers.data?.find(s=>s.name===supplier);const {data,error}=await supabase.functions.invoke("claude-request-assistant",{body:{request_id:requestId,action,conversation_id:history.data?.conversationId,messages:action==="chat"?[{role:"user",content:preset ?? question}]:undefined,letter_type:letterType,supplier_id:selected?.id}});if(error)throw new Error(await getFunctionErrorMessage(error,"Claude недоступен"));if(!data?.text)throw new Error("Claude не вернул ответ");setQuestion("");}
  catch(e){setError(e instanceof Error?e.message:"Не удалось получить ответ");}
  finally{await qc.invalidateQueries({queryKey:["claude-request-history",requestId]});setPending(false);}
 };
 const copy=async(text:string)=>{try{await navigator.clipboard.writeText(text);toast({ title: "Скопировано" });}catch{toast({ title: "Не удалось скопировать", variant: "destructive" });}};
 return <div className="flex h-full min-h-0 min-w-0 flex-col bg-card">
 <div className="shrink-0 border-b border-border p-3"><Button variant="ghost" className="min-h-11 px-0" onClick={onBack}><ArrowLeft/>Назад к заявке</Button><h3 className="text-base font-semibold">AI-помощник</h3><div className="mt-2 flex flex-wrap gap-2"><Button variant="outline" className="min-h-11" disabled={waitingForChat} onClick={()=>void send("summary")}>Сводка</Button><Button variant="outline" className="min-h-11" disabled={pending} onClick={()=>setLetter(v=>!v)}>Письмо поставщику</Button><Button variant="outline" className="min-h-11" disabled={waitingForChat} onClick={()=>void send("next_step")}>Что дальше</Button></div>
 <div className="mt-2 flex flex-wrap gap-1">
 <Button type="button" variant="outline" size="sm" onClick={()=>setInvoiceOpen(v=>!v)}>Проверить счёт</Button>
 {["Сравни коммерческие предложения", "Проверь логистику", "Рассчитай доставку по известным параметрам и тарифам", "Найди аналогичные закупки", "Подготовь задачу исполнителю"].map(p =>
   <Button key={p} variant="ghost" size="sm" disabled={waitingForChat} onClick={()=>void send("chat",p)}>{p}</Button>)}
 </div>
 {invoiceOpen&&<div className="mt-3 space-y-2">
   <Select value={invoicePath} onValueChange={v=>{setInvoicePath(v);setInvoiceResult(null);}}>
    <SelectTrigger><SelectValue placeholder="Выберите прикреплённый счёт"/></SelectTrigger>
    <SelectContent>{invoiceFiles.map(f=><SelectItem key={f.path} value={f.path}>{f.name}</SelectItem>)}</SelectContent>
   </Select>
   {offers.isError&&<p role="alert">Не удалось загрузить КП.</p>}
   {!!offers.data?.length&&<div className="space-y-2">
     <Select value={offerId||"none"} onValueChange={v=>{setOfferId(v==="none"?"":v);setComparable(false);setInvoiceResult(null);}}>
       <SelectTrigger><SelectValue placeholder="КП для сравнения"/></SelectTrigger>
       <SelectContent><SelectItem value="none">Без сравнения с КП</SelectItem>
         {offers.data.map(o=><SelectItem key={o.id} value={o.id}>{o.label}</SelectItem>)}</SelectContent>
     </Select>
     {offerId&&<label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={comparable}
       onChange={e=>{setComparable(e.target.checked);setInvoiceResult(null);}}/>
       Подтверждаю одинаковый состав поставки, валюту и учёт НДС в итогах</label>}
   </div>}
   <Button type="button" disabled={!invoicePath||pending||(!!offerId&&!comparable)} onClick={()=>void validateInvoice()}>Проверить расчёт</Button>
   {invoiceResult&&<div className="rounded border p-2 text-sm" role="status">
    <p>{invoiceResult.status==="passed"?"Расчёт совпадает":invoiceResult.status==="failed"?"Обнаружены расхождения":"Недостаточно данных для проверки"}</p>
    {invoiceResult.gross&&invoiceResult.status!=="undetermined"&&<p>Расчётная сумма с НДС: {invoiceResult.gross}</p>}
    {invoiceResult.comparison?.status==="comparable"&&<div>
      <p>Арифметическая разница: {invoiceResult.comparison.arithmetic_gross}</p>
      <p>Разница с КП после пересчёта: {invoiceResult.comparison.commercial_gross}</p>
      <p>Общая разница: {invoiceResult.comparison.overall_gross}</p>
      {invoiceResult.comparison.lines?.length ? <div className="max-w-full overflow-x-auto"><table className="w-full min-w-[540px] text-left text-xs"><caption className="sr-only">Сравнение позиций счёта и КП</caption><thead><tr><th scope="col">Позиция</th><th scope="col">Кол-во</th><th scope="col">Счёт без НДС</th><th scope="col">КП без НДС</th><th scope="col">Разница с НДС</th></tr></thead><tbody>{invoiceResult.comparison.lines.map((line,i)=><tr key={i} className="border-t"><td>{line.name}</td><td>{line.quantity}</td><td>{line.invoice_net}</td><td>{line.offer_net}</td><td>{line.difference_gross}</td></tr>)}</tbody></table></div> : <p className="text-muted-foreground">Сравнение итогов по выбранному КП. Строки и условия проверьте вручную.</p>}
    </div>}
    {invoiceResult.comparison?.status==="undetermined"&&<p>{invoiceResult.comparison.reason}</p>}
    {!!(invoiceResult.warnings.length+invoiceResult.errors.length)&&<p>Проверьте полноту исходных данных и НДС.</p>}
    {invoiceResult.duplicatesChecked === false && <p>Проверка совпадающих файлов недоступна.</p>}
    {!!invoiceResult.duplicateCount && <p>Найдены возможные дубли в доступных заявках: {invoiceResult.duplicateCount}. Проверьте вручную.</p>}
    {invoiceResult.bankStatus==="review"&&<p className="text-destructive">Реквизиты отличаются от карточки поставщика. Проверьте их независимо перед оплатой.</p>}
    {invoiceResult.bankStatus==="undetermined"&&<p className="text-muted-foreground">Сверка банковских реквизитов не выполнена или данных недостаточно.</p>}
    {invoiceResult.cached&&<p className="text-muted-foreground">Использован сохранённый результат распознавания этого файла.</p>}
    <p className="text-muted-foreground">Источник: {invoiceFiles.find(f=>f.path===invoicePath)?.name}. Распознавание требует проверки.</p>
   </div>}
 </div>}
 {letter&&<div className="mt-3 space-y-2"><Select value={letterType} onValueChange={setLetterType}><SelectTrigger className="min-h-11"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="quote">Запрос КП</SelectItem><SelectItem value="shipment">Уточнить отгрузку</SelectItem><SelectItem value="invoice">Запрос счёта</SelectItem></SelectContent></Select><ContractorSelect value={supplier} onChange={setSupplier} options={(suppliers.data??[]).map(s=>({value:s.id,label:s.name}))} placeholder="Поставщик (необязательно)"/><Button className="min-h-11" disabled={waitingForChat||suppliers.isLoading} onClick={()=>void send("supplier_letter")}>Подготовить письмо</Button></div>}</div>
 <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-3" aria-live="polite">{history.isError&&<p role="alert" className="text-sm text-destructive">Не удалось загрузить историю</p>}{history.data?.messages.map(m=>{const reply=parseReply(m.content);return <div key={m.id} className="min-w-0 border-b border-border pb-3"><p className="mb-1 text-xs text-muted-foreground">{m.role==="user"?"Вы":"AI-помощник"}</p><div className="prose prose-sm max-w-none break-words text-foreground [&_*]:text-inherit"><ReactMarkdown>{reply.text??""}</ReactMarkdown></div>{m.role==="assistant"&&<><Button variant="ghost" className="min-h-11" onClick={()=>void copy(reply.text??"")}><Copy/>Копировать</Button><div className="space-y-2">{reply.proposals?.map((p,i)=><ClaudeTaskProposal key={i} proposal={p}/>)}</div></>}</div>;})}{pending&&<p role="status" className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin"/>Помощник готовит ответ…</p>}{error&&<p role="alert" className="text-sm text-destructive">{error}</p>}</div>
 <form className="shrink-0 border-t border-border bg-card p-3 pb-[max(12px,env(safe-area-inset-bottom))]" onSubmit={e=>{e.preventDefault();void send("chat");}}><div className="flex items-end gap-2"><Textarea aria-label="Вопрос помощнику" placeholder="Вопрос по этой заявке" value={question} onChange={e=>setQuestion(e.target.value)} rows={2} className="min-h-11 min-w-0 resize-none"/><Button type="submit" size="icon" className="h-11 w-11 shrink-0" disabled={waitingForChat||!question.trim()} aria-label="Отправить вопрос"><Send/></Button></div><p className="mt-2 text-xs text-muted-foreground">Проверяйте выводы по источникам CRM.</p></form>
</div>;
}
