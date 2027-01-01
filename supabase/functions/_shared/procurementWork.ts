export type WorkLine = { id:string; quantity:number|null };
export type WorkReceipt = { request_item_id:string|null; accepted_qty:number; defect_qty:number };
export type WorkRequest = {
 status:string; archived?:boolean; priority?:string|null; planned_delivery_date?:string|null;
 delivery_date?:string|null; actual_arrival_date?:string|null; invoice_number?:string|null;
 payment_percent?:number|null; payment_status?:string|null; shipment_date?:string|null;
};
export type WorkAction = { label:string; reason:string; rank:number };
const closed=new Set(["Выполнено","Доставлено","Закрыто","Отменено","Отмена"]);
const norm=(s:string)=>s.toLocaleLowerCase("ru").replace(/ё/g,"е").trim();
/** Read-only projection of posted batches. Defects do not count as accepted. */
export function receiptProgress<T extends WorkLine>(lines:T[], receipts:WorkReceipt[]|null) {
 const totals=new Map<string,{accepted:number; defects:number}>();
 for(const row of receipts??[]){
  if(!row.request_item_id)continue;
  const total=totals.get(row.request_item_id)??{accepted:0,defects:0};
  total.accepted+=Number(row.accepted_qty);
  total.defects+=Number(row.defect_qty);
  totals.set(row.request_item_id,total);
 }
 const round=(n:number)=>Number(n.toPrecision(15));
 return lines.map(line=>{
  const total=totals.get(line.id);
  const accepted=receipts===null?null:round(total?.accepted??0);
  const defects=receipts===null?null:round(total?.defects??0);
  const remaining=accepted===null||line.quantity==null?null:round(Math.max(0,line.quantity-accepted));
  return {line,accepted,defects,remaining,posted:!!total};
 });
}

/** No AI calls. Unknown receipt data must never be treated as zero. */
export function procurementActions(r:WorkRequest, lines:WorkLine[], receipts:WorkReceipt[]|null, today:string, progress=receiptProgress(lines,receipts)):WorkAction[] {
 if(r.archived||closed.has(r.status))return [];
 const actions:WorkAction[]=[];
 const add=(label:string,reason:string,rank:number)=>actions.push({label,reason,rank});
 const remaining=receipts===null?null:progress.filter(p=>p.remaining!==null&&p.remaining>0);
 const due=(r.planned_delivery_date||r.delivery_date||"").slice(0,10);
 const late=!!due&&due<today&&!r.actual_arrival_date;
 if(["Новая заявка","Новая","На доработке","На доработку"].includes(r.status)) add("Отработать закупку","Нужно проверить характеристики и подобрать поставщика",3);
 if(["КП","Коммерческое предложение","Запрос КП","Ожидание КП"].includes(r.status)) add("Уточнить КП","Ожидается предложение поставщика",3);
 if(r.status==="На согласовании")add("Согласовать","Заявка на согласовании",2);
 if(["Счёт в бухгалтерии","В оплату","В ТО","ТО"].includes(r.status))add("Проверить оплату",r.payment_percent!=null?`Оплачено ${r.payment_percent}%`:"Проверьте фактическую оплату",1);
 if(["Счёт","В работе"].includes(r.status))add("Проверить заказ","Уточните подтверждение заказа и условия поставки",3);
 if(r.status==="Готов к отгрузке"||r.status==="Готов к отгрузке ")add("Проверить отгрузку","Товар готов к отгрузке",2);
 if(["В пути","Доставлено в ТК"].includes(r.status)&&!r.actual_arrival_date)
  add("Проверить доставку",late?`Плановый срок ${due} прошёл`:"Ожидается доставка",late?0:4);
 if(r.actual_arrival_date||(remaining!==null&&remaining.length>0&&progress.some(p=>p.posted))){
  if(remaining===null||!lines.length||remaining.length||progress.some(p=>p.remaining===null)) add("Проверить приёмку",remaining?.length?`Не полностью принято позиций: ${remaining.length}`:"Есть дата прибытия, проверьте приёмку",late?0:2);
 }
 return actions;
}

export type CrmSupplier = { id:string; name:string; category:string; nomenclature:string|null; city:string|null; phone:string|null; email:string|null; reliability:string; status:string };
/** Match only catalogue evidence. Reliability is the CRM label, never a product guarantee. */
export function matchCrmSuppliers(description:string, suppliers:CrmSupplier[]):CrmSupplier[] {
 const tokens=[...new Set(norm(description).match(/[\p{L}\p{N}]{4,}/gu)??[])].slice(0,8);
 return suppliers.filter(s=>s.status==="Активный"&&s.reliability==="Надёжный")
  .map(s=>({s,score:tokens.filter(t=>norm(s.nomenclature??"").includes(t)).length}))
  .filter(x=>x.score>0).sort((a,b)=>b.score-a.score||a.s.name.localeCompare(b.s.name,"ru"))
  .slice(0,10).map(x=>x.s);
}

export type ComparableOffer = { name:string|null; price:number|null; currency:string|null; unit:string|null; match:string };
/** A price ranking is valid only for exact matches with identical currency and unit. */
export function comparableOfferOrder<T extends ComparableOffer>(offers:T[]):{ordered:T[]; cheapest:T|null} {
 const exact=offers.filter(o=>o.match==="exact"&&o.price!==null&&Number.isFinite(o.price)&&o.price>=0&&!!o.currency?.trim()&&!!o.unit?.trim());
 const same=exact.length>0&&exact.every(o=>norm(o.currency!)===norm(exact[0].currency!)&&norm(o.unit!)===norm(exact[0].unit!));
 const ordered=same?[...exact].sort((a,b)=>a.price!-b.price!):[];
 return {ordered,cheapest:ordered[0]??null};
}
