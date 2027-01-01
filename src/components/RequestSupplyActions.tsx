import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog,DialogContent,DialogTitle } from "@/components/ui/dialog";
import type { calculateCoverage,SupplyOptions } from "@/lib/requestSupply";

type Choice={item:string;label:string;max:number;order?:string;balance?:string;release?:string};
export function RequestSupplyActions({rows,options,requestId}:{rows:ReturnType<typeof calculateCoverage>;options:SupplyOptions;requestId:string}){
 const client=useQueryClient();
 const [choice,set]=useState<Choice|null>(null),[qty,amount]=useState(""),[busy,working]=useState(false),[error,notice]=useState("");
 function select(c:Choice){set(c);amount(String(c.max));notice("")}
 async function save(){
  if(!choice||busy)return;
  working(true);
  try{
   const {error}=await (supabase as any).rpc("change_supply_link",{p_request:requestId,p_item:choice.item,
    p_order:choice.order??null,p_balance:choice.balance??null,p_qty:Number(qty),p_release:choice.release??null});
   if(error)throw error;
   set(null);
   await client.invalidateQueries({queryKey:["request-warehouse-insight-v2"]});
  }catch{notice("Операция не подтверждена. Обновите остатки и проверьте права и привязки.")}
  finally{working(false)}
 }
 return <details className="rounded-lg border p-3" open={options.links.some(l=>l.stale)}>
  <summary className="cursor-pointer font-medium">Заказы и резерв ТМЦ · {options.links.length}</summary>
  {options.links.map(l=>{
   const name=rows.find(r=>r.lineId===l.item)?.item.name??"Позиция изменилась";
   return <div key={l.id} className="mt-2 border-t pt-2">{name} · {l.order?"Ожидаем отгрузку":"Резерв ТМЦ"} · {l.qty} {l.stale&&"· Требуется сверка"}
    <Button type="button" size="sm" variant="outline" onClick={()=>select({item:l.item,release:l.id,max:l.qty,label:name+" · "+l.qty+(l.order?" · убрать из расчёта без отмены заказа":" · снять резерв ТМЦ")})}>{l.order?"Снять привязку":"Снять резерв"}</Button></div>
  })}
  {rows.map(r=>{
   const item=r.lineId;
   if(!item||r.issue||!r.gap)return null;
   const orders=options.orders.filter(o=>!options.links.some(l=>l.order===o.id));
   const balances=options.balances.filter(b=>b.product===r.item.product_id&&b.qty>0&&b.unit.trim().toLowerCase()===r.item.unit?.trim().toLowerCase());
   return <div key={item} className="mt-3 space-y-2 border-t pt-2">
    <b>{r.item.name} · не обеспечено {r.gap} {r.item.unit}</b>
    {orders.map(o=><div key={o.id}>{o.name} · {o.qty} · {o.status==="draft"?"Черновик":o.status}
     <Button type="button" variant="outline" size="sm" onClick={()=>select({item,order:o.id,max:Math.min(o.qty,r.gap),label:o.name+" → "+r.item.name+" · "+r.item.unit})}>Сверить заказ</Button></div>)}
    {balances.map(b=><div key={b.id}>{b.name} · {b.batch} · свободно {b.qty} {b.unit}
     <Button type="button" size="sm" onClick={()=>select({item,balance:b.id,max:Math.min(b.qty,r.gap),label:b.name+" · "+b.batch+" → "+r.item.name+" · "+b.unit})}>Зарезервировать {Math.min(b.qty,r.gap)}</Button></div>)}
    {!orders.length&&!balances.length&&<p className="text-muted-foreground">Нет свободных партий ТМЦ и новых строк закупки.</p>}
   </div>
  })}
  {!rows.some(r=>r.lineId)&&<p>Для привязки добавьте отдельные позиции заявки.</p>}
  <Dialog open={!!choice} onOpenChange={v=>{if(!v&&!busy)set(null)}}>
   <DialogContent><DialogTitle>{choice?.release?"Снять привязку или резерв":choice?.order?"Подтвердить заказ":"Резерв на складе ТМЦ"}</DialogTitle>
    <p>{choice?.label}</p>
    {choice&&!choice.release&&<label>{choice.order?"Подтверждаю, что поставщик принял заказ. Осталось отгрузить":"Количество в резерв. Перед выдачей снимите резерв"}
     <input type="number" step="any" className="block w-full rounded border p-2" value={qty} min={0} max={choice.max} onChange={e=>amount(e.target.value)}/></label>}
    {error&&<p role="alert">{error}</p>}
    <Button type="button" disabled={busy||!choice||!(Number(qty)>0&&Number(qty)<=choice.max)} onClick={()=>void save()}>Подтвердить</Button>
   </DialogContent>
  </Dialog>
 </details>
}
