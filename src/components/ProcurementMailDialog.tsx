import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Mail } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { mailDraft, validEmail, supplierReplyStatus, freshReplyCount, type MailObservation, type MailKind, type MailLine } from "../../supabase/functions/_shared/procurementMail";

import { previewMailDocument } from "@/lib/mailRecognitionPreview";
const db=supabase as any;
type Line=MailLine & {id:string;request_id:string};
type Supplier={id:string;name:string;email:string|null};
type History=MailObservation&{id:string;recipient:string;subject:string;body:string;state:string;created_at:string;sent_at:string|null;supplier_id:string;request_ids:string[];kind:MailKind};
export function ProcurementMailDialog({organizationId,requestIds,kind,defaultSupplierId}:{organizationId:string;requestIds:string[];kind:MailKind;defaultSupplierId?:string}){
 const [open,setOpen]=useState(false),[supplier,setSupplier]=useState(""),[email,setEmail]=useState("");
 const [subject,setSubject]=useState(""),[body,setBody]=useState(""),[selected,setSelected]=useState<string[]>([]);
 const [positionsChanged,setPositionsChanged]=useState(false);
 const [confirm,setConfirm]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const [thread,setThread]=useState<{id:string;snippet?:string;receivedAt?:string|null;attachments:{id:string;name:string}[] }[]|null>(null),[threadRecord,setThreadRecord]=useState("");
 const [historyOpen,setHistoryOpen]=useState(false);
 const [pendingAttachment,setPendingAttachment]=useState<{messageId:string;gmailMessageId:string;attachmentId:string;name:string}|null>(null);
 const [targetRequest,setTargetRequest]=useState("");
 const [recognized,setRecognized]=useState<ReturnType<typeof previewMailDocument>|null>(null);
 const [signature,setSignature]=useState(""),[signatureBusy,setSignatureBusy]=useState(false);
 const [operation,setOperation]=useState(""),[search,setSearch]=useState("");
 const initialized=useRef("");
 const client=useQueryClient(), ids=[...new Set(requestIds)].sort(), key=ids.join(",");
 const data=useQuery({queryKey:["procurement-mail-data",organizationId,key],enabled:open&&ids.length>0&&ids.length<=20,queryFn:async()=>{
  const {data:session,error:authError}=await supabase.auth.getUser();
  if(authError||!session.user)throw new Error("Войдите в CRM.");
  const [r,i,s,c,g,personal]=await Promise.all([
   supabase.from("requests").select("id,description,quantity,unit").eq("organization_id",organizationId).in("id",ids),
   supabase.from("request_items").select("id,request_id,name,article,unit,quantity").eq("organization_id",organizationId).in("request_id",ids),
   supabase.from("suppliers").select("id,name,email").eq("organization_id",organizationId).order("name").limit(1000),
   db.from("procurement_mail_settings").select("signature,card_path").eq("organization_id",organizationId).maybeSingle(),
   supabase.functions.invoke("procurement-mail",{body:{action:"status",organizationId}}),
   db.from("procurement_mail_user_signatures").select("signature").eq("organization_id",organizationId).eq("user_id",session.user.id).maybeSingle()
  ]);
  if(r.error||i.error||s.error||c.error||g.error||personal.error||r.data?.length!==ids.length)throw new Error("Не удалось загрузить данные запроса.");
  const lines:Line[]=(i.data??[]).map(x=>({...x,id:x.id}));
  for(const x of r.data??[])if(!i.data?.some(y=>y.request_id===x.id))lines.push({id:x.id,request_id:x.id,name:x.description,quantity:x.quantity,unit:x.unit});
  return {lines,requests:r.data??[],userId:session.user.id,suppliers:(s.data??[]) as Supplier[],signature:personal.data?.signature||c.data?.signature||"",organizationSignature:c.data?.signature||"",cardPath:c.data?.card_path as string|null,configured:g.data?.configured===true,threadRead:g.data?.threadRead===true};
 }});
 const history=useQuery({queryKey:["procurement-mail-history",organizationId,key],enabled:open&&ids.length>0,refetchInterval:open&&historyOpen?60000:false,refetchIntervalInBackground:false,queryFn:async()=>{
  const {data,error}=await db.from("procurement_mail_messages").select("id,recipient,subject,body,state,created_at,sent_at,supplier_id,request_ids,kind,reply_count,reply_checked_at,reply_check_error").eq("organization_id",organizationId).overlaps("request_ids",ids).order("created_at",{ascending:false}).limit(50);
  if(error)throw error;return data as History[];
 }});
 const tracked=(history.data??[]).filter(h=>h.state==="sent").slice(0,10);
 const tracking=useQuery({queryKey:["procurement-mail-tracking",organizationId,tracked.map(h=>h.id).join(",")],
  enabled:false,
  queryFn:async()=>{
   const {data,error}=await supabase.functions.invoke("procurement-mail",{body:{action:"threads",organizationId,messageIds:tracked.map(h=>h.id)}});
   if(error)throw error;
   void client.invalidateQueries({queryKey:["procurement-mail-history",organizationId]});
   return data as {results:{id:string;count:number|null}[];checkedAt:string};
  }});
 useEffect(()=>{
  if(!open){initialized.current="";return;}
  initialized.current="";
  setPositionsChanged(false);setHistoryOpen(false);setSupplier(defaultSupplierId??"");setEmail("");setThread(null);setPendingAttachment(null);setRecognized(null);setTargetRequest("");setConfirm(false);setNotice("");setSearch("");setOperation(crypto.randomUUID());
 },[open,key,defaultSupplierId,organizationId]);
 useEffect(()=>{
  if(!open||!data.data)return;
  const initKey=organizationId+"|"+key+"|"+kind+"|"+(defaultSupplierId??"");
  if(initialized.current===initKey)return;
  initialized.current=initKey;
  if(defaultSupplierId)setEmail(data.data.suppliers.find(s=>s.id===defaultSupplierId)?.email??"");
  setSignature(data.data.signature);
  const d=mailDraft(kind,data.data.lines,data.data.signature);
  setPositionsChanged(false);setSelected(data.data.lines.map(x=>x.id));setSubject(d.subject);setBody(d.body);
 },[open,data.data,kind,defaultSupplierId,key,organizationId]);
 const regenerate=()=>{
  if(!data.data)return;
  const d=mailDraft(kind,data.data.lines.filter(x=>selected.includes(x.id)),signature);
  setSubject(d.subject);setBody(d.body);setPositionsChanged(false);setConfirm(false);
 };
 const saveSignature=async(reset=false)=>{
  if(!data.data||(!reset&&!signature.trim()))return;
  setSignatureBusy(true);setNotice("");
  try{
   const result=reset?await db.from("procurement_mail_user_signatures").delete().eq("organization_id",organizationId).eq("user_id",data.data.userId):
    await db.from("procurement_mail_user_signatures").upsert({organization_id:organizationId,user_id:data.data.userId,signature:signature.trim()});
   if(result.error)throw result.error;
   const next=reset?data.data.organizationSignature:signature.trim();
   setSignature(next);
   client.setQueryData(["procurement-mail-data",organizationId,key],{...data.data,signature:next});
   const d=mailDraft(kind,data.data.lines.filter(x=>selected.includes(x.id)),next);
   setBody(d.body);setPositionsChanged(false);setConfirm(false);
   setNotice("Подпись сохранена. Проверьте обновлённый текст письма.");
  }catch{setNotice("Не удалось сохранить личную подпись.");}finally{setSignatureBusy(false);}
 };
 const send=async()=>{
  if(!data.data?.cardPath||!confirm||busy||signatureBusy||positionsChanged||!supplier||!validEmail(email)||!operation||!selected.length)return;
  const selectedRequestIds=[...new Set(data.data.lines.filter(l=>selected.includes(l.id)).map(l=>l.request_id))];
  if(!selectedRequestIds.length)return;
  setBusy(true);setNotice("");
  try{
   const {data:res,error}=await supabase.functions.invoke("procurement-mail",{body:{action:"send",organizationId,operationKey:operation,requestIds:selectedRequestIds,supplierId:supplier,recipient:email,kind,subject,body,cardPath:data.data.cardPath,confirmed:true}});
   if(error||res?.state!=="sent")throw new Error("Отправка не подтверждена. Проверьте историю и Gmail перед повтором.");
   setNotice("Письмо отправлено.");setConfirm(false);setOperation("");
  }catch(e){setNotice(e instanceof Error?e.message:"Проверьте историю отправки.");}
  finally{setBusy(false);void client.invalidateQueries({queryKey:["procurement-mail-history",organizationId]});}
 };
 const loadThread=async(id:string)=>{
  setBusy(true);setNotice("");setThread(null);setPendingAttachment(null);setRecognized(null);setTargetRequest("");setThreadRecord(id);
  try{
   const {data,error}=await supabase.functions.invoke("procurement-mail",{body:{action:"thread",organizationId,messageId:id}});
   if(error)throw error;setThread(data.replies??[]);void client.invalidateQueries({queryKey:["procurement-mail-history",organizationId]});
  }catch{setNotice("Не удалось прочитать ответы Gmail.");}finally{setBusy(false);}
 };
 const attach=async()=>{
  if(!pendingAttachment||!targetRequest||!ids.includes(targetRequest)||!history.data?.find(h=>h.id===pendingAttachment.messageId)?.request_ids.includes(targetRequest))return;
  setBusy(true);setNotice("");
  try{
   const {data,error}=await supabase.functions.invoke("procurement-mail",{body:{action:"link",organizationId,
    messageId:pendingAttachment.messageId,gmailMessageId:pendingAttachment.gmailMessageId,
    attachmentId:pendingAttachment.attachmentId,requestId:targetRequest,confirmed:true}});
   if(error||!data?.linked)throw new Error();
   setNotice("PDF прикреплён к заявке.");setPendingAttachment(null);setRecognized(null);setThread(null);
   void client.invalidateQueries({queryKey:["requests"]});
  }catch{setNotice("Не удалось прикрепить PDF. Проверьте документы заявки перед повтором.");}
  finally{setBusy(false);}
 };
 const selectAttachment=(recordId:string,messageId:string,attachmentId:string,name:string)=>{
  const available=ids.filter(id=>history.data?.find(h=>h.id===recordId)?.request_ids.includes(id));
  setPendingAttachment({messageId:recordId,gmailMessageId:messageId,attachmentId,name});
  setTargetRequest(available.length===1?available[0]:"");setRecognized(null);
 };
 const recognize=async()=>{
  if(!pendingAttachment||busy)return;
  setBusy(true);setNotice("");setRecognized(null);
  const record=history.data?.find(h=>h.id===pendingAttachment.messageId);
  if(!record){setBusy(false);return;}
  try{
   const {data:attachment,error}=await supabase.functions.invoke("procurement-mail",{body:{action:"attachment",organizationId,
    messageId:pendingAttachment.messageId,gmailMessageId:pendingAttachment.gmailMessageId,attachmentId:pendingAttachment.attachmentId}});
   if(error||typeof attachment?.file!=="string")throw new Error();
   const parsed=await supabase.functions.invoke("recognize-invoice",{body:{organizationId,file:attachment.file,fileName:attachment.name,fileType:"application/pdf",mode:record.kind==="quote"?"offer":"all"}});
   if(parsed.error||parsed.data?.error)throw new Error();
   setRecognized(previewMailDocument(parsed.data));
  }catch{setNotice("Не удалось распознать PDF. Документ можно прикрепить без распознавания.");}finally{setBusy(false);}
 };
 const availableTargets=data.data?.requests.filter(r=>history.data?.find(h=>h.id===pendingAttachment?.messageId)?.request_ids.includes(r.id))??[];
 return <Dialog open={open} onOpenChange={setOpen}>
  <DialogTrigger asChild><Button type="button" variant="outline" size="sm"><Mail className="h-4 w-4"/>{kind==="quote"?"Запросить КП":"Запросить счёт"}</Button></DialogTrigger>
  <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
   <DialogHeader><DialogTitle>{kind==="quote"?"Запрос коммерческого предложения":"Запрос счёта"}</DialogTitle></DialogHeader>
   {ids.length>20?<p>Выберите не более 20 заявок.</p>:data.isLoading?<p>Загрузка…</p>:data.isError?<p role="alert">Не удалось загрузить настройки и позиции. <Button variant="ghost" onClick={()=>void data.refetch()}>Повторить</Button></p>:data.data&&<div className="space-y-3">
    {!data.data.configured&&<p className="text-sm text-amber-700">Gmail не подключён для организации. Доступна подготовка письма.</p>}
    {!signature&&<p className="text-sm text-amber-700">Настройте подпись организации.</p>}
    {!data.data.cardPath&&<p className="text-sm text-amber-700">Администратору нужно загрузить оригинальную карточку в настройках организации.</p>}
    <label className="block text-sm">Поиск поставщика<Input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Название"/></label>
    <label className="block text-sm">Поставщик<select className="mt-1 w-full rounded-md border bg-background p-2" value={supplier} onChange={e=>{setSupplier(e.target.value);setEmail(data.data!.suppliers.find(x=>x.id===e.target.value)?.email||"");setConfirm(false);}}>
     <option value="">Выберите поставщика</option>{data.data.suppliers.filter(s=>s.id===supplier||s.name.toLowerCase().includes(search.toLowerCase())).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
    </select></label>
    <label className="block text-sm">Email получателя<Input type="email" value={email} onChange={e=>{setEmail(e.target.value);setConfirm(false);}}/></label>
    <details><summary className="cursor-pointer text-sm">Позиции письма</summary>
     {data.data.lines.map(l=><label key={l.id} className="flex gap-2 py-1 text-sm"><input type="checkbox" checked={selected.includes(l.id)} onChange={()=>{setSelected(old=>old.includes(l.id)?old.filter(x=>x!==l.id):[...old,l.id]);setPositionsChanged(true);setConfirm(false);}}/>{l.name} · {l.article||"—"} · {l.quantity} {l.unit}</label>)}
     <Button type="button" size="sm" variant="outline" onClick={regenerate}>Обновить письмо по позициям</Button>
    </details>
    <details><summary className="cursor-pointer text-sm">Личная подпись</summary>
     <p className="text-xs text-muted-foreground">Сохранение или сброс обновляет текст письма по выбранным позициям.</p>
     <Textarea value={signature} maxLength={1000} onChange={e=>{setSignature(e.target.value);setConfirm(false);}}/>
     <div className="flex flex-wrap gap-2 pt-1"><Button size="sm" variant="outline" disabled={signatureBusy||busy||!signature.trim()} onClick={()=>void saveSignature()}>Сохранить личную подпись</Button>
     <Button size="sm" variant="ghost" disabled={signatureBusy||busy} onClick={()=>void saveSignature(true)}>Подпись организации</Button></div>
    </details>
    {positionsChanged&&<p className="text-xs text-amber-700">Позиции изменились — обновите текст письма перед отправкой.</p>}
    <label className="block text-sm">Тема<Input value={subject} maxLength={200} onChange={e=>{setSubject(e.target.value);setConfirm(false);}}/></label>
    <label className="block text-sm">Текст письма<Textarea className="min-h-60" value={body} maxLength={20000} onChange={e=>{setBody(e.target.value);setConfirm(false);}}/></label>
    <p className="text-xs text-muted-foreground">Вложение · {data.data.cardPath?"Оригинальная карточка предприятия PDF":"Карточка не загружена"}</p>
    <label className="flex gap-2 text-sm"><input type="checkbox" checked={confirm} onChange={e=>setConfirm(e.target.checked)}/>Подтверждаю отправку письма указанному получателю</label>
    <div className="flex flex-wrap gap-2">
     <Button disabled={busy||signatureBusy||positionsChanged||!confirm||!operation||!supplier||!validEmail(email)||!data.data.configured||!data.data.cardPath||!signature.trim()||!selected.length||!subject.trim()||!body.trim()} onClick={()=>void send()}>{busy?"Отправка…":"Отправить"}</Button>
     <Button variant="outline" onClick={()=>{void navigator.clipboard.writeText(subject+"\n\n"+body).then(()=>setNotice("Письмо скопировано.")).catch(()=>setNotice("Не удалось скопировать."));}}>Копировать текст</Button>
    </div>
    {notice&&<p role="status" className="text-sm">{notice}</p>}
    <details open={historyOpen} onToggle={e=>setHistoryOpen(e.currentTarget.open)}><summary className="cursor-pointer text-sm font-medium">История запросов</summary>
     {data.data.threadRead&&tracked.length>0&&<div className="text-xs text-muted-foreground py-2">
      {tracking.isError?"Не удалось обновить ответы.":tracking.isFetching?"Проверяем ответы Gmail…":"Фоновая проверка открытых закупок за 30 дней. Срок ожидания — 48 часов."}
      <Button size="sm" variant="ghost" disabled={tracking.isFetching||busy} onClick={()=>void tracking.refetch()}>Обновить</Button>
     </div>}
     {history.isError?<p>Не удалось загрузить историю.</p>:history.data?.length?history.data.map(h=><div key={h.id} className="border-b py-2 text-sm">
      <p>{h.subject} · {h.recipient}</p>
      {h.state==="sent"&&data.data!.threadRead&&(()=>{const count=freshReplyCount(h);const state=supplierReplyStatus(count,h.sent_at);return <p className={state==="overdue"?"text-amber-700":"text-muted-foreground"}>{state==="replied"?"Получено ответов: "+count:state==="overdue"?"Нет ответа более 48 часов":state==="waiting"?"Ожидается ответ":h.reply_check_error?"Проверка не удалась":"Актуальная проверка отсутствует"}</p>;})()}<p className="text-muted-foreground">{new Date(h.created_at).toLocaleString("ru-RU")} · {h.state==="sent"?"Отправлено":h.state==="unknown"?"Результат неизвестен":"Отправляется"}</p>
      <Button size="sm" variant="ghost" disabled={busy||!h.request_ids.every(id=>ids.includes(id))} onClick={()=>{setSelected(data.data!.lines.filter(l=>h.request_ids.includes(l.request_id)).map(l=>l.id));setPositionsChanged(false);setSubject(h.subject);setBody(h.body);setEmail(h.recipient);setSupplier(data.data!.suppliers.some(s=>s.id===h.supplier_id)?h.supplier_id:"");setOperation(crypto.randomUUID());setConfirm(false);setNotice("Проверьте письмо перед повторной отправкой.");}}>Подготовить повторный запрос</Button>
      {h.state==="sent"&&data.data!.threadRead&&<Button size="sm" variant="ghost" disabled={busy} onClick={()=>void loadThread(h.id)}>Проверить ответы</Button>}
     </div>):<p className="text-sm text-muted-foreground">Запросов пока нет.</p>}
     {thread&&<div className="space-y-2 rounded-lg border bg-muted/30 p-3">
      <p className="text-sm font-medium">{thread.length?"Получено ответов: "+thread.length:"Ответов пока нет"}</p>
      {thread.length>0&&!thread.some(m=>m.attachments.length>0)&&<p className="text-xs text-muted-foreground">В ответах нет PDF-вложений. </p>}
      {thread.map(m=><div key={m.id} className="border-t pt-2 space-y-1">
       {m.receivedAt&&<p className="text-xs text-muted-foreground">{new Date(m.receivedAt).toLocaleString("ru-RU")}</p>}
       {m.snippet&&<p className="text-sm whitespace-pre-wrap break-words">{m.snippet}</p>}
       {m.attachments.map(a=><Button key={a.id} size="sm" variant="outline" disabled={busy} onClick={()=>selectAttachment(threadRecord,m.id,a.id,a.name)}>{a.name}</Button>)}
      </div>)}
     </div>}
     {pendingAttachment&&<div className="space-y-2 rounded border p-2">
      <p className="text-sm font-medium">{pendingAttachment.name}</p>
      <Button size="sm" variant="outline" disabled={busy||!!recognized} onClick={()=>void recognize()}>Распознать PDF через AI</Button>
      {recognized&&<div className="space-y-1 rounded bg-muted/40 p-2 text-sm"><p className="font-medium">Предварительный результат · проверьте по оригиналу</p>
       <p>Поставщик: {recognized.supplier||"Не определён"}</p>{recognized.invoiceNumber&&<p>Номер счёта: {recognized.invoiceNumber}</p>}
       <p>Сумма: {recognized.amount||"Не определена"} {recognized.currency}</p>{recognized.terms&&<p>Условия: {recognized.terms}</p>}
       {recognized.items.map((item,i)=><p className="break-words" key={i}>{item.name}{item.article?" · "+item.article:""}{item.quantity?" · "+item.quantity+" "+item.unit:""}{item.price?" · "+item.price:""}</p>)}
       <p className="text-xs text-muted-foreground">Данные не записаны в заявку; распознавание не подтверждает цену или количество.</p>
      </div>}
      <label className="block text-sm">Заявка для прикрепления<select className="mt-1 w-full rounded-md border bg-background p-2" disabled={busy} value={targetRequest} onChange={e=>setTargetRequest(e.target.value)}>
       <option value="">Выберите заявку</option>{availableTargets.map(r=><option key={r.id} value={r.id}>{r.description}</option>)}</select></label>
      <Button size="sm" disabled={busy||!targetRequest} onClick={()=>void attach()}>Подтвердить прикрепление</Button> <Button size="sm" variant="ghost" disabled={busy} onClick={()=>{setPendingAttachment(null);setRecognized(null);}}>Отмена</Button>
     </div>}
    </details>
   </div>}
  </DialogContent>
 </Dialog>;
}
