import { ProcurementFollowupButton } from "@/components/ProcurementFollowupButton";
import { useState } from "react";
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
export function ProcurementWorkQueue({organizationId}:{organizationId:string}){
 const [open,setOpen]=useState(false),[page,setPage]=useState(0);
 const {hasPermission}=useUserPermissions();
 const warehouse=hasPermission("erp.warehouse");
 const query=useQuery({queryKey:["procurement-work-queue",organizationId,page,warehouse],enabled:open&&hasPermission("crm.requests"),staleTime:60000,queryFn:async()=>{
  const {data:requests,count,error}=await supabase.from("requests")
   .select("id,description,status,archived,priority,planned_delivery_date,delivery_date,actual_arrival_date,invoice_number,payment_percent,payment_status,shipment_date,executor",{count:"exact"})
   .eq("organization_id",organizationId).eq("archived",false).not("status","in",closed)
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
 return <section className="space-y-2 rounded-lg border p-3">
  <button type="button" className="font-semibold text-left" aria-expanded={open} onClick={()=>setOpen(!open)}>{open?"▾":"▸"} Очередь действий снабженца</button>
  {open&&<><p className="text-xs text-muted-foreground">По активным заявкам. Действия рассчитаны по статусам и данным приёмки без вызова AI.</p>
   {query.isLoading&&<p className="text-sm">Загрузка очереди…</p>}
   {query.isError&&<p role="alert" className="text-sm text-destructive">Не удалось загрузить очередь. <Button variant="ghost" size="sm" onClick={()=>void query.refetch()}>Повторить</Button></p>}
   {query.data?.receiptUnknown&&<p className="text-sm text-muted-foreground">Данные приёмки недоступны. Остаток требует ручной проверки.</p>}
   {query.data?.rows.map(r=><div key={r.id} className="space-y-1 border-t pt-2 text-sm">
    <Link className="text-primary underline font-medium" to={intelligenceRequestPath([r.id])}>{r.description}</Link>
    <p className="text-muted-foreground">{r.status} · {r.priority||"Без приоритета"} · {r.executor||"Исполнитель не указан"}{r.planned_delivery_date?" · до "+r.planned_delivery_date:""}</p>
    {r.actions.map(a=><div key={a.label} className="flex flex-wrap items-center gap-2">
     <p><strong>{a.label}</strong> · {a.reason}</p>
     <ProcurementFollowupButton organizationId={organizationId} requestId={r.id} description={r.description}
       executor={r.executor} action={a.label} reason={a.reason} dueDate={r.planned_delivery_date??r.delivery_date}/>
    </div>)}
   </div>)}
   {query.data&&!query.data.rows.length&&<p className="text-sm">На этой странице действий нет.</p>}
   <div className="flex items-center gap-2"><Button size="sm" variant="outline" disabled={!page} onClick={()=>setPage(p=>p-1)}>Назад</Button>
    <span className="text-xs">{page+1}</span><Button size="sm" variant="outline" disabled={!query.data||(page+1)*PAGE>=query.data.count} onClick={()=>setPage(p=>p+1)}>Далее</Button></div>
  </>}
 </section>;
}
