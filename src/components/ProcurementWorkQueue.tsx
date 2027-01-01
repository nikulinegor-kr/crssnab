import { ProcurementFollowupButton } from "@/components/ProcurementFollowupButton";
import { useState } from "react";
import { ArrowRight, ClipboardList, ChevronDown, ChevronUp, Search } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useUserPermissions } from "@/hooks/useUserPermissions";
import { getPriorityColor, getStatusColor } from "@/hooks/useRequestsFilters";
import { groupRequestsByPhase } from "@/lib/requestPhases";
import { CLOSED_REQUEST_STATUSES } from "@/lib/requestStaleness";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { intelligenceRequestPath } from "@/lib/intelligenceRequests";
import { overdueSupplierRequests, type MailFollowupRow } from "../../supabase/functions/_shared/procurementMail";
import { procurementActions, receiptProgress, type WorkReceipt } from "../../supabase/functions/_shared/procurementWork";

const PAGE=40, CHILD_PAGE=500, GROUP_PAGE=5;
const closed="("+CLOSED_REQUEST_STATUSES.map(s=>JSON.stringify(s)).join(",")+")";
function today(){
 return new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Yakutsk",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
}
async function allRows<T>(fetchPage:(from:number,to:number)=>PromiseLike<{data:T[]|null;error:unknown}>,pageSize=CHILD_PAGE):Promise<T[]>{
 const rows:T[]=[];
 for(let from=0;;from+=pageSize){
  const {data,error}=await fetchPage(from,from+pageSize-1);
  if(error)throw error;
  rows.push(...(data??[]));
  if(!data||data.length<pageSize)return rows;
 }
}
const localDate=(value:string|null|undefined)=>value?.slice(0,10).split("-").reverse().join(".")??"";
const priority=(s:string|null)=>s==="Аварийно"?0:s==="Приоритетно"?1:2;
type Filter="all"|"urgent"|"late";
export function ProcurementWorkQueue({organizationId,selectedIds=[]}:{organizationId:string;selectedIds?:string[]}){
 const [open,setOpen]=useState(selectedIds.length===0);
 const [filter,setFilter]=useState<Filter>("all"),[search,setSearch]=useState("");
 const [expanded,setExpanded]=useState<Record<string,boolean>>({});
 const [limits,setLimits]=useState<Record<string,number>>({});
 const {hasPermission}=useUserPermissions();
 const warehouse=hasPermission("erp.warehouse"),supplierAccess=hasPermission("erp.suppliers");
 const query=useQuery({queryKey:["procurement-work-queue",organizationId,warehouse,supplierAccess],enabled:open&&hasPermission("crm.requests"),staleTime:60000,refetchInterval:open?60000:false,refetchIntervalInBackground:false,queryFn:async()=>{
  const requests=await allRows((from,to)=>supabase.from("requests")
   .select("id,description,status,archived,priority,planned_delivery_date,delivery_date,actual_arrival_date,invoice_number,payment_percent,payment_status,shipment_date,executor,request_objects(name)")
   .eq("organization_id",organizationId).eq("archived",false).eq("is_project",false).not("status","in",closed)
   .order("id").range(from,to),PAGE);
  const date=today();
  let receiptUnknown=!warehouse,mailUnknown=false;
  const mailSince=new Date(Date.now()-30*86400000).toISOString();
  const beforeOrder=new Set(["Входящая заявка","Новая заявка","Новая","КП","Коммерческое предложение","Запрос КП","Ожидание КП","В работе","На доработке","На доработку","Обновить счёт","Счёт"]);
  const rows=[];
  for(let from=0;from<requests.length;from+=PAGE){
   const chunk=requests.slice(from,from+PAGE),ids=chunk.map(r=>r.id);
   const [items,receipts,mail]=await Promise.all([
    allRows((first,last)=>supabase.from("request_items").select("id,request_id,name,article,unit,quantity").eq("organization_id",organizationId).in("request_id",ids).order("id").range(first,last)),
    warehouse?allRows((first,last)=>supabase.from("warehouse_receipt_batch_lines")
     .select("id,request_item_id,accepted_qty,defect_qty,warehouse_receipt_batches!inner(request_id)")
     .eq("organization_id",organizationId).eq("warehouse_receipt_batches.organization_id",organizationId).in("warehouse_receipt_batches.request_id",ids).order("id").range(first,last)).catch(()=>null):Promise.resolve(null),
    supplierAccess?allRows<MailFollowupRow>((first,last)=>(supabase as any).from("procurement_mail_messages").select("id,request_ids,supplier_id,kind,state,sent_at,created_at,reply_count,reply_checked_at,reply_check_error").eq("organization_id",organizationId).overlaps("request_ids",ids).gte("created_at",mailSince).order("id").range(first,last)).catch(()=>null):Promise.resolve([] as MailFollowupRow[])
   ]);
   if(receipts===null)receiptUnknown=true;
   if(supplierAccess&&mail===null)mailUnknown=true;
   for(const r of chunk){
    const received:WorkReceipt[]|null=receipts===null?null:receipts.filter(b=>b.warehouse_receipt_batches?.request_id===r.id);
    const lines=items.filter(i=>i.request_id===r.id);
    const progress=receiptProgress(lines,received);
    const actions=procurementActions(r,lines,received,date,progress);
    const outstanding=beforeOrder.has(r.status.trim())?overdueSupplierRequests(mail??[],r.id):0;
    if(outstanding>0)actions.push({label:"Уточнить ответ поставщика",reason:"Нет ответа более 48 часов · запросов: "+outstanding,rank:0});
    if(actions.length)rows.push({...r,actions,progress});
   }
  }
  rows.sort((a,b)=>Math.min(...a.actions.map(x=>x.rank))-Math.min(...b.actions.map(x=>x.rank))||priority(a.priority)-priority(b.priority)||
   (a.planned_delivery_date??a.delivery_date??"9999").localeCompare(b.planned_delivery_date??b.delivery_date??"9999"));
  return {rows,receiptUnknown,mailUnknown};
 }});
 if(!hasPermission("crm.requests"))return null;
 const rows=query.data?.rows??[];
 const urgent=(r:typeof rows[number])=>r.priority==="Аварийно";
 const late=(r:typeof rows[number])=>r.actions.some(a=>a.rank===0);
 const filters=[{key:"all" as const,title:"Все",count:rows.length},{key:"urgent" as const,title:"Аварийные",count:rows.filter(urgent).length},{key:"late" as const,title:"Просроченные",count:rows.filter(late).length}];
 const term=search.trim().toLocaleLowerCase("ru");
 const matches=rows.filter(r=>(filter==="all"|| (filter==="urgent"?urgent(r):late(r)))&&(!term||[r.description,r.request_objects?.name,r.executor,r.status,...r.progress.flatMap(({line})=>[line.name,line.article]),...r.actions.map(a=>a.label)].some(v=>v?.toLocaleLowerCase("ru").includes(term))));
 const groups=groupRequestsByPhase(matches);
 return <section className="min-w-0 overflow-hidden rounded-xl border bg-card">
  <button type="button" className="flex w-full items-center justify-between gap-2 p-4 text-left" aria-expanded={open} onClick={()=>setOpen(!open)}>
   <span className="flex items-center gap-2 font-semibold"><ClipboardList className="h-5 w-5 text-primary"/>Очередь действий</span>
   {open?<ChevronUp className="h-4 w-4 text-muted-foreground"/>:<ChevronDown className="h-4 w-4 text-muted-foreground"/>}
  </button>
  {open&&<div className="space-y-3 border-t p-3 sm:p-4">
   {query.isLoading&&<p role="status" className="text-sm text-muted-foreground">Загрузка активных заявок…</p>}
   {query.isError&&<p role="alert" className="text-sm text-destructive">Не удалось загрузить очередь. <Button variant="ghost" size="sm" onClick={()=>void query.refetch()}>Повторить</Button></p>}
   {query.data&&<>
    <div className="flex flex-wrap gap-1.5" aria-label="Фильтры очереди">
     {filters.map(f=><Button key={f.key} size="sm" variant={filter===f.key?"secondary":"outline"} aria-pressed={filter===f.key} onClick={()=>{setFilter(f.key);setLimits({});}}
      className={filter===f.key?"border border-primary/30":""}>{f.title} · {f.count}</Button>)}
    </div>
    <div className="relative"><Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground"/><Input className="pl-9" value={search} onChange={e=>{setSearch(e.target.value);setLimits({});}} aria-label="Поиск по очереди" placeholder="Заявка, объект, исполнитель, позиция, артикул или действие"/></div>
    <p className="text-xs text-muted-foreground">Заявки с действиями: {matches.length} из {rows.length} · по статусам CRM</p>
    {query.data.mailUnknown&&<p className="rounded-md bg-muted p-2 text-xs text-muted-foreground">Контроль переписки недоступен. Отсутствие ответа не подтверждено.</p>}
    {query.data.receiptUnknown&&<p className="rounded-md bg-muted p-2 text-xs text-muted-foreground">Часть данных приёмки недоступна. Остатки требуют ручной проверки.</p>}
    <div className="max-h-[42rem] space-y-2 overflow-y-auto pr-1">
     {groups.map((g,index)=>{
      const groupOpen=expanded[g.key]??(index===0||g.items.some(r=>selectedIds.includes(r.id))||!!term);
      const limit=limits[g.key]??GROUP_PAGE;
      return <section key={g.key} className="overflow-hidden rounded-lg border">
       <button type="button" aria-expanded={groupOpen} onClick={()=>setExpanded(old=>({...old,[g.key]:!groupOpen}))} className="flex w-full items-center gap-2 bg-muted/50 px-3 py-2.5 text-left hover:bg-muted">
        {groupOpen?<ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground"/>:<ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground"/>}
        <span className={`h-4 w-1 shrink-0 rounded-full ${g.accent}`} aria-hidden="true"/>
        <span className="min-w-0 flex-1 text-sm font-semibold">{g.name}</span>
        <span className="shrink-0 rounded-md bg-background px-2 py-0.5 text-xs font-medium tabular-nums">{g.items.length}</span>
       </button>
       {groupOpen&&<div className="divide-y">
        {g.items.slice(0,limit).map(r=><article key={r.id} className={`space-y-2 p-3 text-sm ${selectedIds.includes(r.id)?"bg-primary/5 ring-1 ring-inset ring-primary":"bg-card"}`}>
         <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-md border bg-background px-1.5 py-0.5 font-medium"><span aria-hidden="true" className="h-2 w-2 rounded-full" style={{backgroundColor:getStatusColor(r.status)}}/>{r.status.trim()}</span>
          <span className="inline-flex items-center gap-1.5 rounded-md border px-1.5 py-0.5"><span aria-hidden="true" className="h-2 w-2 rounded-full" style={{backgroundColor:getPriorityColor(r.priority??"")}}/>{r.priority||"Без приоритета"}</span>
          {late(r)&&<span className="rounded bg-destructive/10 px-1.5 py-0.5 font-medium text-destructive">Срок нарушен</span>}
         </div>
         <Link className="block break-words font-medium leading-snug hover:text-primary hover:underline" to={intelligenceRequestPath([r.id])}>{r.description}</Link>
         <p className="break-words text-xs text-muted-foreground">{r.request_objects?.name??"Объект не указан"} · {r.executor||"Исполнитель не указан"}{r.planned_delivery_date?" · до "+localDate(r.planned_delivery_date):""}</p>
         {r.progress.length>0&&<details className="rounded-md bg-muted/40 p-2 text-xs">
          <summary className="cursor-pointer font-medium">Позиции · {r.progress.length}</summary>
          <ul className="divide-y">
           {r.progress.map(({line,accepted,defects,remaining})=>(
            <li key={line.id} className="space-y-1 break-words py-2">
             <p className="font-medium">{line.name||"Без названия"}{line.article&&" · "+line.article}</p>
             <p>Заявлено {line.quantity??"—"} {line.unit||"ед. не указана"}</p>
             {accepted===null?<p className="text-muted-foreground">Данные приёмки недоступны</p>:
              <p>Принято {accepted} · Брак {defects} · <strong>{remaining===null?"Остаток неизвестен":"Осталось принять "+remaining}</strong></p>}
            </li>
           ))}
          </ul>
         </details>}
         {r.actions.map(a=><div key={a.label} className="space-y-1.5 border-t pt-2">
          <p className="text-xs font-semibold">{a.label}</p>
          <p className="text-xs text-muted-foreground">{a.reason.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g,"$3.$2.$1")}</p>
          <div className="flex flex-wrap items-center justify-between gap-2">
           <Link className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline" to={intelligenceRequestPath([r.id])}>Отработать <ArrowRight className="h-3.5 w-3.5"/></Link>
           <ProcurementFollowupButton organizationId={organizationId} requestId={r.id} description={r.description}
            executor={r.executor} action={a.label} reason={a.reason} dueDate={r.planned_delivery_date??r.delivery_date}/>
          </div>
         </div>)}
        </article>)}
        {g.items.length>limit&&<Button className="w-full rounded-none" variant="ghost" size="sm" onClick={()=>setLimits(old=>({...old,[g.key]:limit+GROUP_PAGE}))}>Показать ещё · {g.items.length-limit}</Button>}
       </div>}
      </section>;
     })}
     {!matches.length&&<p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">Нет заявок по выбранным условиям.</p>}
    </div>
   </>}
  </div>}
 </section>;
}
