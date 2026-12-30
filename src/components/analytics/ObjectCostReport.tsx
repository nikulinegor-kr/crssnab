import { useUserRole } from "@/hooks/useUserRole";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentOrganization } from "@/hooks/useCurrentOrganization";
import { allRows } from "@/hooks/useExecutivePanel";
import { buildObjectCosts, costTotals, type CostEntry, type CostKind, type CostObject, type CostRequest } from "@/lib/objectCostReport";
import { Download, FilePlus2 } from "lucide-react";
import { toast } from "sonner";

const rub = (n: number) => n.toLocaleString("ru-RU", { maximumFractionDigits: 2 }) + " ₽";
const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Yakutsk", year:"numeric",month:"2-digit",day:"2-digit" }).format(new Date());
const columns = "id,description,object_id,contractor,executor,request_type,request_date,payment_date,payment_percent,payment_percentage,payment_status,amount,amount_2,amount_3,invoice_number,invoice_number_2,invoice_number_3";
const kinds: Record<CostKind,string> = { payment:"Оплата", logistics:"Логистика", additional:"Дополнительный расход", refund:"Возврат", adjustment:"Корректировка" };
const statusLabels: Record<string,string> = { ready:"Готово", duplicate:"Есть в отчёте", already_transferred:"Уже перенесено", outside_period:"Другой период", missing_data:"Нет счёта, поставщика или суммы" };

export function ObjectCostReport() {
 const { currentOrgId: org } = useCurrentOrganization();
 const { isAdmin } = useUserRole();
 const db: any = supabase, qc = useQueryClient();
 const [from,setFrom] = useState(today().slice(0,4)+"-01-01"), [to,setTo] = useState(today());
 const [selected,setSelected] = useState<string[]>([]), [contract,setContract] = useState(""), [supplier,setSupplier] = useState(""), [category,setCategory] = useState(""), [executor,setExecutor] = useState("");
 const [report,setReport] = useState(""), [chosen,setChosen] = useState<string[]>([]), [preview,setPreview] = useState<any[] | null>(null), [busy,setBusy] = useState(false);
 const [entryRequest,setEntryRequest] = useState(""), [kind,setKind] = useState<CostKind>("payment"), [slot,setSlot] = useState("1");
 const [amount,setAmount] = useState(""), [date,setDate] = useState(today()), [reference,setReference] = useState("");
 const data = useQuery({ queryKey:["object-costs",org],enabled:!!org,queryFn:async()=>{
   const access=await db.rpc("crss_report_access",{org});
   if(access.error || !access.data) throw Error("Нет доступа к финансовому отчёту");
   const [requests,objects,entries,reports] = await Promise.all([
     allRows<CostRequest>((a,b)=>db.from("requests").select(columns).eq("organization_id",org).eq("is_project",false).order("id").range(a,b)),
     allRows<CostObject>((a,b)=>db.from("request_objects").select("id,name,contract_number").eq("organization_id",org).order("id").range(a,b)),
     allRows<CostEntry>((a,b)=>db.from("crm_cost_entries").select("id,request_id,kind,invoice_slot,amount,entry_date,reference").eq("organization_id",org).order("id").range(a,b)),
     allRows<{id:string;report_number:string;month:number;year:number}>((a,b)=>db.from("agent_report_data").select("id,report_number,month,year").eq("organization_id",org).order("year",{ascending:false}).order("month",{ascending:false}).order("id").range(a,b))
   ]);
   return {requests,objects,entries,reports};
 }});
 const rows = useMemo(()=>buildObjectCosts(data.data?.requests??[],data.data?.objects??[],data.data?.entries??[],{objects:selected,contract,supplier,category,executor,from,to}),[data.data,selected,contract,supplier,category,executor,from,to]);
 const totals = costTotals(rows);
 const grouped = useMemo(()=>{
   const map=new Map<string,typeof rows>();
   for(const r of rows) map.set(r.object,[...(map.get(r.object)??[]),r]);
   return [...map].map(([name,items])=>({name,items,...costTotals(items)}));
 },[rows]);
 const options = (key:"contractor"|"request_type"|"executor") => [...new Set((data.data?.requests??[]).map(r=>r[key]).filter((x):x is string=>!!x))].sort((a,b)=>a.localeCompare(b,"ru"));
 const toggle = (id:string) => {setChosen(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);setPreview(null);};
 const exportXlsx = async () => {
   try {
    const XLSX=await import("xlsx"), wb=XLSX.utils.book_new();
    const summary=grouped.map(g=>({Объект:g.name,Закупки:g.purchased,Оплаты:g.paid,Логистика:g.logistics,Дополнительные:g.additional,Возвраты:g.refunds,Корректировки:g.adjustments,Итого:g.net}));
    XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet([...summary,{Объект:"Итого",Закупки:totals.purchased,Оплаты:totals.paid,Логистика:totals.logistics,Дополнительные:totals.additional,Возвраты:totals.refunds,Корректировки:totals.adjustments,Итого:totals.net}]),"Сводка");
    const detail=(items:typeof rows)=>items.map(r=>({Заявка:r.request.description,Объект:r.object,Контракт:r.contract,Поставщик:r.request.contractor,Исполнитель:r.request.executor,Закупки:r.purchased,Оплаты:r.paid,Остаток:r.outstanding,Логистика:r.logistics,Дополнительные:r.additional,Возвраты:r.refunds,Корректировки:r.adjustments,Оценка:r.estimated?"Да":"Нет"}));
    XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(detail(rows)),"Детализация");
    const used=new Set(["Сводка","Детализация"]);
    for(const g of grouped){let base=g.name.replace(/[\\/?*:[\]]/g," ").slice(0,27)||"Объект",name=base,n=1;while(used.has(name))name=base.slice(0,26)+" "+n++;used.add(name);XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(detail(g.items)),name);}
    XLSX.writeFile(wb,"CRSS-затраты.xlsx");
   } catch {toast.error("Не удалось выгрузить Excel");}
 };
 const doPreview=async()=>{setBusy(true);try{const {data,error}=await db.rpc("preview_agent_expense_transfer",{p_report:report,p_requests:chosen});if(error)throw error;setPreview(data);}catch{toast.error("Не удалось проверить перенос или нет доступа");}finally{setBusy(false);}};
 const transfer=async()=>{setBusy(true);try{const {data,error}=await db.rpc("apply_agent_expense_transfer",{p_report:report,p_requests:chosen});if(error)throw error;toast.success(`Перенесено строк: ${data}`);setPreview(null);setChosen([]);}catch{toast.error("Перенос не выполнен");}finally{setBusy(false);}};
 const addEntry=async()=>{if(!org||!entryRequest||!reference.trim()||!date||!Number.isFinite(Number(amount))||Number(amount)===0||(kind!=="adjustment"&&Number(amount)<0)){toast.error("Проверьте реквизиты расхода");return;}
  setBusy(true);try{const {data:{user}}=await supabase.auth.getUser();if(!user)throw Error();
   const {error}=await db.from("crm_cost_entries").insert({organization_id:org,request_id:entryRequest,kind,invoice_slot:kind==="payment"?Number(slot):null,amount:Number(amount),entry_date:date,reference:reference.trim(),created_by:user.id});
   if(error)throw error;setAmount("");setReference("");await qc.invalidateQueries({queryKey:["object-costs",org]});toast.success("Запись добавлена");
  }catch{toast.error("Не удалось добавить запись. Проверьте права и уникальность документа.");}finally{setBusy(false);}
 };
 const select = (label:string,value:string,change:(v:string)=>void,values:string[]) => <Label className="space-y-1"><span>{label}</span><select className="block w-full rounded-md border bg-background p-2 text-sm" value={value} onChange={e=>change(e.target.value)}><option value="">Все</option>{values.map(v=><option key={v}>{v}</option>)}</select></Label>;
 return <section className="space-y-4 rounded-lg border bg-card p-3 sm:p-5">
  <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-lg font-semibold">Затраты по объектам</h2><p className="text-sm text-muted-foreground">Закупки по дате заявки, оплаты и расходы по дате записи.</p></div>
   <Button variant="outline" disabled={!rows.length} onClick={()=>void exportXlsx()}><Download className="mr-2 h-4 w-4"/>Excel</Button></div>
  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
   <Label>С даты<Input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></Label><Label>По дату<Input type="date" value={to} onChange={e=>setTo(e.target.value)}/></Label>
   <Button variant="outline" onClick={()=>{setFrom("");setTo("");}}>Весь период</Button>
   <details><summary className="cursor-pointer rounded-md border p-2 text-sm">Объекты {selected.length? `· ${selected.length}`:"· все"}</summary><div className="max-h-52 space-y-1 overflow-auto p-2">{data.data?.objects.map(o=><label className="flex gap-2 text-sm" key={o.id}><input type="checkbox" checked={selected.includes(o.id)} onChange={()=>setSelected(old=>old.includes(o.id)?old.filter(x=>x!==o.id):[...old,o.id])}/>{o.name}</label>)}</div></details>
   {select("Контракт",contract,setContract,[...new Set((data.data?.objects??[]).map(o=>o.contract_number).filter((x):x is string=>!!x))])}
   {select("Поставщик",supplier,setSupplier,options("contractor"))}{select("Категория",category,setCategory,options("request_type"))}{select("Исполнитель",executor,setExecutor,options("executor"))}
  </div>
  {data.isLoading?<p>Загрузка…</p>:data.isError?<p role="alert">Не удалось загрузить затраты. Проверьте права доступа и подключение.</p>:<>
   <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[["Закупки",totals.purchased],["Оплаты",totals.paid],["Логистика",totals.logistics],["Доп. расходы",totals.additional],["Возвраты",totals.refunds],["Корректировки",totals.adjustments],["Итого с расходами",totals.net]].map(([label,value])=><div className="rounded-md border p-2" key={label}><p className="text-xs text-muted-foreground">{label}</p><strong>{rub(Number(value))}</strong></div>)}</div>
   <p className="text-sm">Остаток по известным данным за всё время · {rub(rows.reduce((s,r)=>s+(r.outstanding??0),0))}. Неизвестных остатков · {rows.filter(r=>r.outstanding===null).length}.</p>
   {rows.some(r=>r.duplicateInvoice)&&<p role="status" className="text-sm text-amber-700">Повторяющиеся номера счетов одного поставщика исключены из суммы закупок. Проверьте распределение по заявкам.</p>}
   <p className="text-xs text-muted-foreground">Без подтверждённых записей оплата может быть оценена по проценту заявки. Остаток показан за всё время. Расходы без записи не включены.</p>
   {grouped.length===0&&<p>Нет данных за выбранный период.</p>}
   {grouped.map(g=><details key={g.name} className="rounded-md border p-3"><summary className="cursor-pointer font-medium">{g.name} · {rub(g.net)}</summary><div className="mt-2 space-y-2">{g.items.map(r=><div key={r.request.id} className="flex flex-wrap items-start gap-2 border-t pt-2 text-sm"><input aria-label="Выбрать для отчёта агента" type="checkbox" checked={chosen.includes(r.request.id)} onChange={()=>toggle(r.request.id)}/><div className="min-w-0 flex-1"><Link className="text-primary underline" to={`/requests/${r.request.id}`}>{r.request.description}</Link><p>{r.request.contractor||"Без поставщика"} · закупки {rub(r.purchased)} · оплачено {rub(r.paid)}{r.estimated?" (оценка)":""} · остаток {r.outstanding==null?"неизвестен":rub(r.outstanding)}</p>
    {r.entries.map(e=><p key={e.id} className="text-muted-foreground">{e.entry_date} · {kinds[e.kind]} · {rub(e.amount)} · {e.reference}</p>)}</div></div>)}</div></details>)}
   <details className="rounded-md border p-3"><summary className="cursor-pointer font-medium">Перенести в отчёт агента</summary><div className="mt-3 space-y-2"><p className="text-sm">Выберите заявки в детализации, затем существующий отчёт.</p>
    <select className="w-full rounded-md border bg-background p-2" value={report} onChange={e=>{setReport(e.target.value);setPreview(null);}}><option value="">Выберите отчёт</option>{data.data?.reports.map(r=><option key={r.id} value={r.id}>{r.report_number} · {r.month}/{r.year}</option>)}</select>
    <Button variant="outline" disabled={busy||!report||!chosen.length||chosen.length>100} onClick={()=>void doPreview()}>Предпросмотр · {chosen.length}</Button>
    {preview?.map(p=><p key={p.id} className="text-sm">{p.description} · {rub(p.amount)} · {statusLabels[p.status]??p.status}</p>)}
    {preview&&<Button disabled={busy||!preview.some(p=>p.status==="ready")} onClick={()=>void transfer()}>Подтвердить перенос</Button>}
   </div></details>
   {isAdmin&&<details className="rounded-md border p-3"><summary className="cursor-pointer font-medium"><FilePlus2 className="mr-1 inline h-4 w-4"/>Добавить подтверждённый расход</summary><div className="mt-3 grid gap-2 sm:grid-cols-2">
    <Label>Заявка<select className="block w-full rounded-md border bg-background p-2" value={entryRequest} onChange={e=>setEntryRequest(e.target.value)}><option value="">Выберите заявку</option>{data.data?.requests.map(r=><option key={r.id} value={r.id}>{r.description}</option>)}</select></Label>
    <Label>Тип<select className="block w-full rounded-md border bg-background p-2" value={kind} onChange={e=>setKind(e.target.value as CostKind)}>{Object.entries(kinds).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></Label>
    {kind==="payment"&&<Label>Номер счёта<select className="block w-full rounded-md border bg-background p-2" value={slot} onChange={e=>setSlot(e.target.value)}>{[1,2,3].map(n=><option key={n}>{n}</option>)}</select></Label>}
    <Label>Сумма, ₽<Input type="number" step=".01" value={amount} onChange={e=>setAmount(e.target.value)}/></Label><Label>Дата<Input type="date" value={date} onChange={e=>setDate(e.target.value)}/></Label>
    <Label>Документ / основание<Input value={reference} maxLength={200} onChange={e=>setReference(e.target.value)}/></Label>
    <Button disabled={busy} onClick={()=>void addEntry()}>Подтвердить запись</Button><p className="text-xs text-muted-foreground">Добавление доступно администраторам. Запись не меняет статус оплаты заявки.</p>
   </div></details>}
  </>}
 </section>;
}
