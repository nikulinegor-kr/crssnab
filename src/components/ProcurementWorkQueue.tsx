import { ProcurementFollowupButton } from "@/components/ProcurementFollowupButton";
import { useState } from "react";
import { AlertTriangle, ArrowRight, ClipboardList, Clock3, Truck, ChevronDown, ChevronUp } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useUserPermissions } from "@/hooks/useUserPermissions";
import { Button } from "@/components/ui/button";
import { intelligenceRequestPath } from "@/lib/intelligenceRequests";
import { procurementActions, type WorkReceipt } from "../../supabase/functions/_shared/procurementWork";

const PAGE=40;
const closed='("Выполнено","Доставлено","Закрыто","Отменено","Отмена")';
function today(){
 return new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Yakutsk",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
}
export function ProcurementWorkQueue({organizationId,selectedIds=[]}:{organizationId:string;selectedIds?:string[]}){
 const [open,setOpen]=useState(selectedIds.length===0),[page,setPage]=useState(0);
 const [filter,setFilter]=useState<"all"|"urgent"|"buy"|"wait"|"log">("all");
 const {hasPermission}=useUserPermissions();
 const warehouse=hasPermission("erp.warehouse");
 const query=useQuery({queryKey:["procurement-work-queue",organizationId,page,warehouse],enabled:open&&hasPermission("crm.requests"),staleTime:60000,queryFn:async()=>{
  const {data:requests,count,error}=await supabase.from("requests")
   .select("id,description,status,archived,priority,planned_delivery_date,delivery_date,actual_arrival_date,invoice_number,payment_percent,payment_status,shipment_date,executor,request_objects(name)",{count:"exact"})
   .eq("organization_id",organizationId).eq("archived",false).eq("is_project",false).not("status","in",closed)
   .order("request_date",{ascending:false}).order("id").range(page*PAGE,(page+1)*PAGE-1);
  if(error)throw error;
  if(!requests?.length)return {rows:[],count:count??0,receiptUnknown:!warehouse};
  const ids=requests.map(r=>r.id);
  const [items,batches]=await Promise.all([
   supabase.from("request_items").select("id,request_id,quantity").eq("organization_id",organizationId).in("request_id",ids),
   warehouse?supabase.from("warehouse_receipt_batches").select("request_id,warehouse_receipt_batch_lines(request_item_id,accepted_qty,defect_qty)")
    .eq("organization_id",organizationId).in("request_id",ids):Promise.resolve({data:null,error:null})
  ]);
  if(items.error)throw items.error;
  const receiptUnknown=!warehouse||!!batches.error;
  const rows=requests.map(r=>{
   const receipts:WorkReceipt[]|null=receiptUnknown?null:(batches.data??[]).filter(b=>b.request_id===r.id)
    .flatMap(b=>b.warehouse_receipt_batch_lines??[]);
   return {...r,actions:procurementActions(r,(items.data??[]).filter(i=>i.request_id===r.id),receipts,today())};
  }).filter(r=>r.actions.length);
  const priority=(s:string|null)=>s==="Аварийно"?0:s==="Приоритетно"?1:2;
  rows.sort((a,b)=>Math.min(...a.actions.map(x=>x.rank))-Math.min(...b.actions.map(x=>x.rank))||priority(a.priority)-priority(b.priority)||
   (a.planned_delivery_date??a.delivery_date??"9999").localeCompare(b.planned_delivery_date??b.delivery_date??"9999"));
  return {rows,count:count??0,receiptUnknown};
 }});
 if(!hasPermission("crm.requests"))return null;
 const rows=query.data?.rows??[];
 const urgent=(r:typeof rows[number])=>r.priority==="Аварийно"||r.actions.some(a=>a.rank===0);
 const buy=(r:typeof rows[number])=>r.actions.some(a=>["Отработать закупку","Проверить заказ"].includes(a.label));
 const wait=(r:typeof rows[number])=>r.actions.some(a=>["Уточнить КП","Согласовать","Проверить оплату"].includes(a.label));
 const log=(r:typeof rows[number])=>r.actions.some(a=>["Проверить отгрузку","Проверить доставку","Проверить приёмку"].includes(a.label));
 const tiles=[{key:"urgent" as const,title:"Требуют решения",icon:AlertTriangle,match:urgent,color:"text-destructive"},
  {key:"buy" as const,title:"Отработать закупку",icon:ClipboardList,match:buy,color:"text-primary"},
  {key:"wait" as const,title:"Ожидают решения",icon:Clock3,match:wait,color:"text-amber-600"},
  {key:"log" as const,title:"Контроль поставок",icon:Truck,match:log,color:"text-primary"}];
 const matches=filter==="all"?rows:rows.filter(tiles.find(t=>t.key===filter)!.match);
 return <section className="min-w-0 overflow-hidden rounded-xl border bg-card">
  <button type="button" className="flex w-full items-center justify-between gap-2 p-4 text-left" aria-expanded={open} onClick={()=>setOpen(!open)}>
   <span className="flex items-center gap-2 font-semibold"><ClipboardList className="h-5 w-5 text-primary"/>Очередь действий</span>
   {open?<ChevronUp className="h-4 w-4 text-muted-foreground"/>:<ChevronDown className="h-4 w-4 text-muted-foreground"/>}
  </button>
  {open&&<div className="space-y-3 border-t p-3 sm:p-4">
   {query.isLoading&&<p role="status" className="text-sm text-muted-foreground">Загрузка очереди…</p>}
   {query.isError&&<p role="alert" className="text-sm text-destructive">Не удалось загрузить очередь. <Button variant="ghost" size="sm" onClick={()=>void query.refetch()}>Повторить</Button></p>}
   {query.data&&<>
    <div className="grid grid-cols-2 gap-2">
     {tiles.map(t=><button key={t.key} type="button" aria-pressed={filter===t.key} onClick={()=>setFilter(f=>f===t.key?"all":t.key)}
       className={`min-w-0 rounded-lg border p-3 text-left transition-colors hover:bg-muted/60 ${filter===t.key?"border-primary bg-primary/5 ring-1 ring-primary":"bg-background"}`}>
      <t.icon className={`mb-2 h-4 w-4 ${t.color}`}/><div className={`text-2xl font-semibold tabular-nums ${t.color}`}>{rows.filter(t.match).length}</div>
      <div className="text-xs leading-tight text-muted-foreground">{t.title}</div>
     </button>)}
    </div>
    <div className="flex items-center justify-between gap-2">
     <Button size="sm" variant={filter==="all"?"secondary":"ghost"} onClick={()=>setFilter("all")}>Все действия · {rows.length}</Button>
     <span className="text-xs text-muted-foreground">На текущей странице</span>
    </div>
    {query.data.receiptUnknown&&<p className="rounded-md bg-muted p-2 text-xs text-muted-foreground">Данные приёмки недоступны. Остаток требует ручной проверки.</p>}
    <div className="max-h-[36rem] space-y-2 overflow-y-auto pr-1">
     {matches.map(r=><article key={r.id} className={`space-y-2 rounded-lg border p-3 text-sm ${selectedIds.includes(r.id)?"border-primary bg-primary/5":"bg-background"}`}>
      <div className="flex items-start justify-between gap-2">
       <Link className="min-w-0 break-words font-medium hover:text-primary hover:underline" to={intelligenceRequestPath([r.id])}>{r.description}</Link>
       {urgent(r)&&<span className="shrink-0 rounded bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive">Срочно</span>}
      </div>
      <p className="break-words text-xs text-muted-foreground">{r.request_objects?.name??"Объект не указан"} · {r.executor||"Исполнитель не указан"}</p>
      <p className="text-xs text-muted-foreground">{r.status} · {r.priority||"Без приоритета"}{r.planned_delivery_date?" · до "+r.planned_delivery_date:""}</p>
      {r.actions.map(a=><div key={a.label} className="flex flex-wrap items-center justify-between gap-2 border-t pt-2">
       <div className="min-w-0 flex-1"><p className="font-medium">{a.label}</p><p className="text-xs text-muted-foreground">{a.reason}</p></div>
       <ProcurementFollowupButton organizationId={organizationId} requestId={r.id} description={r.description}
        executor={r.executor} action={a.label} reason={a.reason} dueDate={r.planned_delivery_date??r.delivery_date}/>
      </div>)}
      <Link className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline" to={intelligenceRequestPath([r.id])}>Открыть отработку <ArrowRight className="h-3.5 w-3.5"/></Link>
     </article>)}
     {!matches.length&&<p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">На этой странице нет действий по выбранному фильтру.</p>}
    </div>
    <div className="flex items-center justify-between gap-2 border-t pt-3">
     <Button size="sm" variant="outline" disabled={!page} onClick={()=>setPage(p=>p-1)}>Назад</Button>
     <span className="text-xs text-muted-foreground">Стр. {page+1} из {Math.max(1,Math.ceil(query.data.count/PAGE))}</span>
     <Button size="sm" variant="outline" disabled={(page+1)*PAGE>=query.data.count} onClick={()=>setPage(p=>p+1)}>Далее</Button>
    </div>
   </>}
  </div>}
 </section>;
}
