import {PurchaseReview} from "./PurchaseReview"
import type {Change} from "@/lib/reviewWrite"
import type {Product} from "@/lib/combinedPurchases"
import {useState} from "react"
import {useQuery} from "@tanstack/react-query"
import {Link} from "react-router-dom"
import {Button} from "@/components/ui/button"
import {Dialog,DialogContent,DialogTitle} from "@/components/ui/dialog"
import {purchaseReport} from "@/lib/purchaseReport"
import {groupPurchases,fmt,priceRequest,purchaseCsv,type Report,type Source} from "@/lib/combinedPurchases"

function CardLink({row}:{row:Source}){
 return <Link className="block text-primary underline break-words" to={"/requests?request="+encodeURIComponent(row.id)}>{row.title}</Link>
}
export function CombinedPurchases({org,quote}:{org:string;quote:boolean}){
 const [changes,setChanges]=useState<Change[]>([])
 const [saving,setSaving]=useState(false)
 const [notice,report]=useState("")
 const q=useQuery({queryKey:["purchases-from-requests",org],queryFn:()=>purchaseReport(org),retry:false,staleTime:0})
 return <div className="space-y-3">
  <div className="flex flex-wrap items-center gap-3">
   <h2 className="font-semibold text-lg">Закупки из заявок</h2>
   <Button size="sm" variant="outline" disabled={saving||q.isFetching} onClick={()=>void q.refetch()}>{q.isFetching?"Сверяем обеспечение…":"Обновить"}</Button>
   {q.data&&<small>Расчёт на {new Date(q.dataUpdatedAt).toLocaleTimeString("ru-RU")}</small>}
  </div>
  <p className="text-sm text-muted-foreground">Потребность за вычетом приёмки, резервов, подтверждённых заказов и товара в пути. Свободные остатки и предложенные перемещения учитываются после резервирования.</p>
  {q.isError?<p role="alert">Не удалось полностью проверить заявки. Ведомость недоступна. Обновите расчёт.</p>:q.data&&<Sheet key={JSON.stringify(q.data.parts)} report={q.data} quote={quote} busy={saving||q.isFetching} reviewProps={{org,products:q.data.products,changes,setChanges,setBusy:setSaving,notice,report}}/>}
 </div>
}

function Sheet({report,quote,busy,reviewProps}:{report:Report;quote:boolean;busy:boolean;reviewProps:{org:string;products:Product[];changes:Change[];setChanges:(c:Change[])=>void;setBusy:(v:boolean)=>void;notice:string;report:(v:string)=>void}}){
 const [site,setSite]=useState("")
 const [multi,setMulti]=useState(false)
 const [omit,setOmit]=useState<string[]>([])
 const [letter,setLetter]=useState("")
 const [copied,setCopied]=useState("")
 const sites=new Map([...report.parts,...report.review].map(r=>[r.siteId||"none",r.site||"Без объекта"]))
 const groups=groupPurchases(report.parts,site,multi)
 const selected=groups.filter(g=>!omit.includes(g.id))
 const lines=groups.flatMap(g=>g.rows)
 const review=report.review.filter(r=>!site||(r.siteId||"none")===site)
 function download(){
  const a=document.createElement("a")
  a.href=URL.createObjectURL(new Blob([purchaseCsv(selected,window.location.origin)],{type:"text/csv;charset=utf-8"}))
  a.download="CRSS-распределение.csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
 }
 return <div className="space-y-4 text-sm">
  <div className="flex flex-wrap gap-3 items-center">
   <select className="max-w-full rounded-lg border bg-background p-2" aria-label="Объект" value={site} onChange={e=>{setSite(e.target.value);setMulti(false);setOmit([])}}>
    <option value="">Все объекты</option>
    {[...sites].map(([id,name])=><option key={id} value={id}>{name}</option>)}
   </select>
   <label className="flex items-center gap-2"><input type="checkbox" disabled={!!site} checked={multi} onChange={e=>{setMulti(e.target.checked);setOmit([])}}/>Для нескольких объектов</label>
  </div>
  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
   {Object.entries({"Заявок с дефицитом":new Set(lines.map(l=>l.id)).size,"Строк к закупке":lines.length,"После объединения":groups.length,"В ведомости":selected.length}).map(([label,n])=><div className="rounded-xl border p-3 bg-card last:bg-primary/5" key={label}>{label}<b className="block text-xl">{n}</b></div>)}
  </div>
  <PurchaseReview {...reviewProps} rows={review} busy={busy}/>
  <div className="grid gap-4 items-start lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
   <section className="rounded-xl border bg-card min-w-0 divide-y">
    <div className="flex flex-wrap items-center justify-between p-3 gap-2"><h3 className="font-semibold">Потребность по материалам</h3>
    <Button size="sm" variant="outline" disabled={!groups.length} onClick={()=>setOmit(selected.length?groups.map(g=>g.id):[])}>{selected.length?"Снять выбор":"Выбрать все"}</Button></div>
    {!groups.length&&<p className="p-4">{review.length?"Нет готовых позиций. Откройте раздел «На сверке».":"Нет подходящих позиций с дефицитом."}</p>}
    {groups.map(g=><div key={g.id} className="p-4 space-y-2">
     <label className="flex items-center gap-3 cursor-pointer">
      <input type="checkbox" checked={!omit.includes(g.id)} onChange={e=>setOmit(e.target.checked?omit.filter(id=>id!==g.id):[...omit,g.id])}/>
      <span className="min-w-0 flex-1 break-words"><b>{g.name}</b><small className="block text-muted-foreground">{g.article||"Без артикула"} · объектов к поставке {g.count}</small></span>
      <b className="text-primary">{fmt(g.buy)} {g.unit}</b>
     </label>
     <details><summary className="cursor-pointer text-primary">Расчёт по заявкам · {g.rows.length}</summary>
      {g.rows.map(p=><div key={p.line} className="rounded-lg bg-muted/50 p-3 my-2">
       <b>{p.site}</b><CardLink row={p}/>
       <p>Нужно {fmt(p.q)} · принято {fmt(p.accepted)} · резерв {fmt(p.reserve)} · ждём отгрузки {fmt(p.ordered)} · в пути {fmt(p.road)}</p>
       <b>Купить {fmt(p.buy)} {p.unit}</b>
      </div>)}
     </details>
    </div>)}

   </section>
   <aside className="rounded-xl border bg-card p-4 space-y-3 lg:sticky lg:top-16">
    <h3 className="font-semibold">Ведомость поставщику</h3>
    <div className="max-h-72 overflow-auto divide-y">{selected.map(g=><div key={g.id} className="flex justify-between gap-3 py-2">
     <span className="break-words min-w-0">{g.name}<small className="block">{g.article}</small></span><b className="shrink-0">{fmt(g.buy)} {g.unit}</b>
    </div>)}</div>
    {!selected.length&&<p>Выберите материалы для ведомости.</p>}
    {quote&&<Button className="w-full" disabled={busy||!selected.length} onClick={()=>{setCopied("");setLetter(priceRequest(selected))}}>Посмотреть запрос цен</Button>}
    <Button className="w-full" variant="outline" disabled={busy||!selected.length} onClick={download}>Распределение · CSV</Button>
    <small className="block text-muted-foreground">CSV для снабжения содержит объекты и ссылки на заявки. Поставщику предназначен только текст запроса. Заказы не создаются.</small>
   </aside>
  </div>
  {quote&&<Dialog open={!!letter} onOpenChange={v=>{if(!v)setLetter("")}}><DialogContent>
    <DialogTitle>Запрос цен</DialogTitle>
    <textarea aria-label="Текст запроса" className="border rounded p-3 h-64" value={letter} onChange={e=>{setLetter(e.target.value||" ");setCopied("")}}/>
    <Button disabled={busy} onClick={async()=>{try{await navigator.clipboard.writeText(letter);setCopied("Скопировано")}catch{setCopied("Выделите текст и скопируйте вручную")}}}>Скопировать текст</Button>
    <p role="status">{copied||"Предпросмотр без отправки письма"}</p>
  </DialogContent></Dialog>}
 </div>
}
