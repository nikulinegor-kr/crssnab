import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { reconcileLogistics,calculateFreight } from "@/lib/logisticsReconciliation";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

async function allRows(query:(start:number,end:number)=>PromiseLike<{data:any[]|null;error:any}>){
  const rows:any[]=[];
  for(let start=0;;start+=500){const {data,error}=await query(start,start+499);if(error)throw error;
    rows.push(...(data??[]));if(!data||data.length<500)return rows;}
}
export function LogisticsReconciliation({requestId,organizationId,revision}:{requestId:string;organizationId:string;revision:string}){
  const [open,setOpen]=useState(false);
  const [distance,setDistance]=useState(""),[rate,setRate]=useState(""),[fixed,setFixed]=useState("0");
  const data=useQuery({queryKey:["logistics-reconciliation",organizationId,requestId,revision],enabled:open,queryFn:async()=>{
    const db:any=supabase;
    const [ordered,shipments,batches]=await Promise.all([
      allRows((a,b)=>db.from("request_items").select("id,name,unit,quantity").eq("organization_id",organizationId).eq("request_id",requestId).order("id").range(a,b)),
      allRows((a,b)=>db.from("request_shipments").select("id,status,load_date").eq("organization_id",organizationId).eq("request_id",requestId).order("id").range(a,b)),
      allRows((a,b)=>db.from("warehouse_receipt_batches").select("id").eq("organization_id",organizationId).eq("request_id",requestId).order("id").range(a,b)),
    ]);
    const active=shipments.filter(s=>s.load_date&&s.status!=="Ожидает погрузки"||["Загружена","В пути","Доставлено в ТК","Доставлено","Прибыла","Разгружена","Завершена"].includes(s.status)).map(s=>s.id);
    const shipped:any[]=[],received:any[]=[];
    for(let i=0;i<active.length;i+=100)shipped.push(...await allRows((a,b)=>db.from("shipment_items").select("material_name,unit,quantity").eq("organization_id",organizationId).in("shipment_id",active.slice(i,i+100)).order("id").range(a,b)));
    const ids=batches.map(b=>b.id);
    for(let i=0;i<ids.length;i+=100)received.push(...await allRows((a,b)=>db.from("warehouse_receipt_batch_lines").select("request_item_id,accepted_qty,defect_qty").eq("organization_id",organizationId).in("batch_id",ids.slice(i,i+100)).order("id").range(a,b)));
    return reconcileLogistics(ordered,shipped,received);
  }});
  const total=distance!==""&&rate!==""?calculateFreight(Number(distance),Number(rate),Number(fixed)):null;
  return <details className="rounded-md border p-3 text-sm" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer font-medium">Сверка поставок и расчёт доставки</summary>
    {open&&<div className="mt-3 space-y-3">
      {data.isLoading&&<p>Загрузка…</p>}{data.isError&&<p role="alert">Не удалось загрузить данные сверки.</p>}
      {data.data?.lines.map(l=><div key={l.id} className="border-b pb-2"><div className="font-medium">{l.name}</div>
        <div className="text-muted-foreground">Заказано {l.quantity??"—"} · Отправлено {l.sent} · Принято {l.accepted} · Брак {l.defect} · Осталось отправить {l.remaining??"—"} {l.unit}</div>
        {l.over&&<p className="text-destructive">Количество требует сверки</p>}</div>)}
      {!!data.data?.unresolved&&<p role="status">Строк без однозначного соответствия: {data.data.unresolved}. Проверьте наименования и единицы.</p>}
      <div className="grid gap-2 sm:grid-cols-3">{([["Расстояние, км",distance,setDistance],["Тариф, ₽/км",rate,setRate],["Фиксированно, ₽",fixed,setFixed]] as const).map(([label,value,set])=>
        <div key={label}><Label>{label}</Label><Input type="number" min="0" step="any" value={value} onChange={e=>set(e.target.value)}/></div>)}</div>
      {total!==null&&<p>Расчёт по введённому тарифу — {total.toLocaleString("ru-RU")} ₽</p>}
    </div>}
  </details>;
}
