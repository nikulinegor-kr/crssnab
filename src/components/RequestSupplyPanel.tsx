import { RequestTransfers } from "./RequestTransfers";
import { RequestSupplyActions } from "./RequestSupplyActions";
import type { SupplyOptions } from "@/lib/requestSupply";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useUserPermissions } from "@/hooks/useUserPermissions";
import { calculateCoverage, type Snapshot } from "@/lib/requestSupply";
import type { WarehouseInsight } from "@/lib/warehouseIntelligence";

export function RequestSupplyPanel({organizationId,requestId,defaultOpen=false,readOnly=false}:{
 organizationId:string; requestId:string; defaultOpen?:boolean; readOnly?:boolean;
}){
 const {hasPermission}=useUserPermissions();
 const [stockOpen,setStockOpen]=useState(defaultOpen);
 const allowed=hasPermission("erp.warehouse")&&hasPermission("crm.requests");
 const stock=useQuery({queryKey:["request-warehouse-insight-v2",organizationId,requestId],
  enabled:stockOpen&&allowed,staleTime:0,refetchInterval:stockOpen?60000:false,
  queryFn:async()=>{
   const id=requestId;
   const [s,r,i,m,b]=await Promise.all([
    supabase.rpc("request_warehouse_insight",{_request:id}),
    supabase.from("requests").select("archived,status,actual_arrival_date,reserve_on_warehouse,product_id").eq("organization_id",organizationId).eq("id",id).single(),
    supabase.from("request_items").select("id,name,quantity,unit,price",{count:"exact"}).eq("organization_id",organizationId).eq("request_id",id),
    supabase.from("stock_movements").select("product_id,warehouse_id,type,quantity",{count:"exact"}).eq("organization_id",organizationId).eq("request_id",id).in("type",["RESERVE","UNRESERVE","IN_TRANSIT"]),
    supabase.from("warehouse_receipt_batch_lines").select("request_item_id,accepted_qty,unit,warehouse_receipt_batches!inner(request_id)",{count:"exact"}).eq("organization_id",organizationId).eq("warehouse_receipt_batches.organization_id",organizationId).eq("warehouse_receipt_batches.request_id",id)
   ]);
   if(s.error||r.error||i.error||m.error||b.error||[i,m,b].some(x=>x.count!==x.data?.length))throw new Error("Неполные данные склада");
   const options=await (supabase as any).rpc("request_supply_options",{p_request:id});
   if(options.error)throw options.error;
   return {archived:r.data.archived,stock:s.data,snap:{options:options.data as SupplyOptions,items:i.data,moves:m.data,receipts:b.data,status:r.data.status,arrived:!!r.data.actual_arrival_date,reserved:!!r.data.reserve_on_warehouse,product:r.data.product_id}};
  }});

 if(!allowed)return null;
 return (
   <section className="[container-type:inline-size] min-w-0 break-words rounded-lg border bg-card p-3"><h4 className="font-medium">Обеспечение заявки</h4><Button type="button" size="sm" variant="ghost" aria-expanded={stockOpen} onClick={()=>setStockOpen(!stockOpen)}>{stockOpen?"Скрыть":"Показать расчёт и склады"}</Button>
    {!stockOpen?null:!hasPermission("erp.warehouse")?<p className="text-sm text-muted-foreground">Нет доступа к складам.</p>:
     stock.isLoading?<p className="text-sm text-muted-foreground">Проверяем остатки…</p>:
     stock.isError?<p role="alert" className="text-sm text-destructive">Не удалось проверить остатки. <Button type="button" size="sm" variant="ghost" onClick={()=>void stock.refetch()}>Повторить</Button></p>:
     <><Button type="button" size="sm" variant="ghost" disabled={stock.isFetching} onClick={()=>void stock.refetch()}>{stock.isFetching?"Обновление…":"Обновить остатки"}</Button>{stock.data&&<WarehouseInsight key={requestId} org={organizationId} verify={async()=>{const fresh=await stock.refetch({throwOnError:true});if(JSON.stringify(fresh.data)!==JSON.stringify(stock.data))throw new Error("Обеспечение изменилось. Повторите подбор")}} requestId={requestId} {...stock.data} readOnly={readOnly} canQuote={!readOnly&&hasPermission('erp.suppliers')} />}</>}
   </section>
 );
}

function WarehouseInsight({stock,snap,canQuote,readOnly,requestId,org,verify,archived}:{org:string;verify:()=>Promise<void>;archived:boolean|null;requestId:string;stock:unknown;snap:Snapshot;canQuote:boolean;readOnly:boolean}) {
 const [move,setMove]=useState(false),[draft,setDraft]=useState(false);
 if(stock===null||stock===undefined)return <p className="text-sm text-muted-foreground">Складские данные недоступны.</p>;
 if(!Array.isArray(stock)||!stock.length)return <p className="text-sm text-muted-foreground">Нет данных для сопоставления.</p>;
 if(!stock.some(x=>Array.isArray(x.warehouses)))return <p className="text-sm text-muted-foreground">Повторите отработку для проверки резервов и остатков по складам.</p>;
 const rows=calculateCoverage(stock as WarehouseInsight[],snap);
 const buy=rows.map(r=>move?r.plan?.missing??r.gap:r.plan?.shortage??r.gap);
 const review=rows.filter(r=>r.issue).length;
 const need=rows.filter((r,i)=>!r.issue&&buy[i]>0);
 const priced=need.length&&need.every(r=>r.price>0);
 const total=rows.reduce((v,r,i)=>v+(r.issue||!buy[i]?0:r.price*buy[i]),0);
 const labels=["Нужно","Принято","Резерв","Ждём отгрузки","В пути","Дефицит","Купить"];
 const one=rows.length===1?rows[0]:null;
 const segments=one&&!one.issue?[one.accepted,one.reserve,one.ordered,one.road,one.gap]:[];
 return <div className="mt-2 space-y-3 text-sm">
  <div className="grid gap-3 [@container(min-width:620px)]:grid-cols-2">
   <div>{one&&!one.issue?<><strong className="text-2xl">{Math.floor((1-one.gap/one.q)*100+1e-9)}%</strong> обеспечено · из {one.q} {one.item.unit}
    <div className="my-2 flex h-3 overflow-hidden rounded-full">{segments.map((n,i)=><span key={i} style={{width:n/one.q*100+"%",background:["#129875","#3976e9","#875aca","#efa937","#dce3ee"][i]}}/>)}</div>
    <div className="grid grid-cols-2 gap-1">{segments.map((n,i)=><span key={i}>{labels[i+1]} · <b>{n}</b></span>)}</div></>:<p>Позиций · {rows.length} · полностью обеспечено · {rows.filter(r=>!r.issue&&!r.gap).length}</p>}
    {!!review&&<p className="text-amber-700">Требуют сверки · {review}</p>}</div>
   <div className="rounded-xl bg-primary/5 p-4 text-primary">{move?"После перемещений":"Предварительно к закупке"}
    <div className="text-xl font-semibold">{one?(one.issue?"Нужна сверка":buy[0]+" "+(one.item.unit??"")):"Позиций · "+need.length}</div>
    {!!priced&&!review&&<p>По ценам заявки · {total.toLocaleString("ru-RU",{maximumFractionDigits:2})} ₽</p>}
   </div>
  </div>
  {!readOnly&&!archived&&snap.options&&!["Выполнено","Закрыто","Доставлено","Отмена","Отменено","Завершено"].includes(snap.status)&&<RequestTransfers key={org+requestId} org={org} request={requestId} rows={rows} verify={verify}/>}
  {!readOnly&&snap.options&&<RequestSupplyActions rows={rows} options={snap.options} requestId={requestId}/>}
  {rows.some(r=>r.plan?.moves.length)&&<label className="flex gap-2"><input type="checkbox" checked={move} onChange={e=>{setMove(e.target.checked);setDraft(false)}}/>Учесть предложенные перемещения в расчёте закупки</label>}
  <details className="rounded-lg border p-3"><summary className="cursor-pointer font-medium">Расчёт по позициям · {rows.length}</summary>
   <div className="mt-2 hidden grid-cols-7 text-xs text-muted-foreground [@container(min-width:620px)]:grid">{labels.map(l=><span key={l}>{l}</span>)}</div>
   {rows.map((r,i)=><div key={i} className="border-t py-2"><b>{r.item.name} · {r.item.unit}</b>
    {r.issue?<p className="text-amber-700">{r.issue}</p>:<div className="grid grid-cols-3 gap-y-2 [@container(min-width:620px)]:grid-cols-7">{[r.q,r.accepted,r.reserve,r.ordered,r.road,r.gap,buy[i]].map((v,j)=><div key={j} className="break-all"><span className="block text-xs text-muted-foreground [@container(min-width:620px)]:hidden">{labels[j]}</span>{v}</div>)}</div>}
   </div>)}
  </details>
  {canQuote&&!!need.length&&!review&&<><Button type="button" size="sm" onClick={()=>setDraft(!draft)}>{draft?"Скрыть черновик":"Подготовить запрос КП"}</Button>
   {draft&&<textarea aria-label="Черновик запроса КП" className="min-h-32 w-full rounded-lg border bg-background p-3" readOnly value={"Добрый день! Просим предоставить цены, наличие и сроки поставки по позициям:\n"+rows.map((r,i)=>buy[i]>0?r.item.name+" — "+buy[i]+" "+r.item.unit:"").filter(Boolean).join("\n")}/>}</>}
  <details><summary className="cursor-pointer font-medium">Наличие на складах</summary>{stock.map((item:any,i:number)=>{
  const plan=rows[i].plan;
  return <div key={i} className="text-sm">
  <strong>{item.name}</strong> · Потребность {item.quantity} {item.unit}
  {item.match_count!==1?<p className="text-muted-foreground">{item.match_count>1?"Неоднозначная номенклатура":"Точное совпадение не найдено"}</p>:
   <>{item.warehouses.map((w:any)=><div key={w.id} className="border-t py-1">
    {w.name} · факт {w.actual} · резерв {w.reserved} · доступно {w.available}
   </div>)}
   {!item.warehouses.length&&<p>Складов нет.</p>}
   {plan?<div className="my-2 rounded-md bg-muted p-2">
    <p>Из свободного остатка объекта · {plan.local} {item.unit}</p>
    <p>Не хватает на объекте · {plan.shortage} {item.unit}</p>
    {plan.moves.length>0&&<p>Возможное перемещение · {Number(plan.moves.reduce((sum,m)=>sum+m.quantity,0).toPrecision(15))} {item.unit}</p>}
    <strong>{plan.moves.length?"После предложенных перемещений останется закупить":"Расчётно к закупке"} · {plan.missing} {item.unit}</strong>
   </div>:<p className="text-amber-700">Расчёт недоступен. Проверьте объект, количество, единицы и склады.</p>}
   {item.warehouses.filter((w:any)=>Number(item.min_stock)>0&&Number(w.available)>Number(item.min_stock)).map((w:any)=><p key={w.id} className="text-muted-foreground">
    {w.name}: выше минимального уровня на {Number(w.available)-Number(item.min_stock)} {item.unit}
   </p>)}
   {item.warehouses.filter((w:any)=>w.last_movement&&Date.now()-Date.parse(w.last_movement)>90*86400000&&Number(w.available)>0).map((w:any)=><p key={w.id} className="text-muted-foreground">{w.name}: нет движений более 90 дней, проверьте неликвид.</p>)}
   {plan?.moves.map(s=><div key={s.source.id} className="rounded bg-muted p-2">
    Переместить {s.quantity} {item.unit}: {s.source.name} → {s.target.name}
    <span> · расчёт по складскому учёту. Для проведения проверьте партии ТМЦ выше.</span>
   </div>)}
   <a className="text-primary underline" href="/warehouse">Проверить пополнение и резервы</a></>}
 </div>})}</details><p className="text-xs text-muted-foreground">Закупка учитывает свободные остатки объекта. При наличии приёмки по товару свободный запас повторно не вычитается. Перемещения требуют подтверждения. Учтены только подтверждённые остатки заказов. Свободные партии ТМЦ учитываются после резервирования.</p></div>;
}
