import {useMemo,useState} from "react"
import {Link} from "react-router-dom"
import {useQuery,useQueryClient} from "@tanstack/react-query"
import {Button} from "@/components/ui/button"
import {Dialog,DialogContent,DialogTitle} from "@/components/ui/dialog"
import {key,type Product,type Review} from "@/lib/combinedPurchases"
import {proposal,uniqueProduct,unitKey,transit} from "@/lib/reviewProposal"
import {canReview,changeLine,type Change,type Decision} from "@/lib/reviewWrite"

type Entry=ReturnType<typeof proposal>&{id:string;r:Review}
const label=(p:Product)=>[p.name,p.article,p.unit].filter(Boolean).join(" · ")
export function PurchaseReview({org,rows,products,changes,setChanges,busy,setBusy,notice,report}:{
 org:string;rows:Review[];products:Product[];changes:Change[];setChanges:(c:Change[])=>void;busy:boolean;setBusy:(v:boolean)=>void;notice:string;report:(v:string)=>void
}){
 const client=useQueryClient()
 const permission=useQuery({queryKey:["purchase-edit",org],queryFn:()=>canReview(org)})
 const [filter,filterBy]=useState(0),[search,find]=useState(""),[focus,pick]=useState("")
 const [checked,check]=useState<string[]>([])
 const entries=useMemo(()=>rows.map((r,i)=>({id:r.line?.id||r.id+":"+i,r,...proposal(r,products)})),[rows,products])
 const visible=entries.filter(e=>(!filter||(filter===1?e.bulk:filter===2?e.r.empty:!e.bulk&&!e.r.empty))&&
   key([e.r.name,e.r.site,e.r.title,e.r.line?.article,e.r.reason].join(" ")).includes(key(search)))
 const current=visible.find(e=>e.id===focus)||visible[0]
 const bulk=visible.filter(e=>e.bulk)
 const selected=bulk.filter(e=>checked.includes(e.id))
 const enabled=permission.data===true&&!busy
 async function apply(list:Decision[],undo=false){
   if(!enabled||!list.length)return
   const msg=list.map(d=>d.r.site+" · "+d.r.name+" → "+label(d.p)+" × "+d.qty).join("\n")
   if(!window.confirm((undo?"Отменить последнее действие? Новые строки будут удалены, прежние значения восстановлены.":"Изменить позиции в заявках?")+"\n"+msg))return
   setBusy(true);report("")
   const saved:Change[]=[]
   try{
     for(const d of list)saved.push(await changeLine(org,d,undo?changes[saved.length]:undefined))
   }catch{report("Остановлено после "+saved.length+" из "+list.length+". Проверьте права, текущие данные, заказы и складские связи.")}
   finally{
     if(saved.length===list.length)report((undo?"Отменено":"Сохранено")+" · "+saved.length+". Проверьте обновлённый расчёт.")
     if(undo)setChanges(changes.slice(saved.length))
     else if(saved.length)setChanges(saved.reverse())
     check([])
     await Promise.allSettled(["purchases-from-requests","request-warehouse-insight-v2","requests","request-items","wh-qr"].map(k=>client.invalidateQueries({queryKey:[k]})))
     setBusy(false)
   }
 }
 return <div className="space-y-2 p-3 text-sm">
  {changes.length>0&&<Button variant="outline" size="sm" disabled={!enabled} onClick={()=>void apply(changes,true)}>Отменить последнее действие · {changes.length}</Button>}
  <p role="status">{busy?"Повторная проверка и сохранение…":notice}</p>
  {!!rows.length&&<details className="rounded-xl border bg-card p-3">
   <summary className="cursor-pointer font-semibold text-amber-800">На сверке · {rows.length} вне ведомости</summary>
   <div className="my-3 flex flex-wrap gap-2">
    {["Все","Точные","Без позиций","Уточнить"].map((x,i)=><Button size="sm" key={x} variant={i===filter?"default":"outline"} onClick={()=>{filterBy(i);check([])}}>{x}</Button>)}
    <input type="search" className="border rounded p-2 w-full" placeholder="Материал, объект, артикул или причина" value={search} onChange={e=>{find(e.target.value);check([])}}/>
    <Button size="sm" disabled={!enabled||!bulk.length} variant="outline" onClick={()=>check(selected.length?[]:bulk.map(e=>e.id))}>{selected.length?"Снять выбор":"Выбрать точные"} · {bulk.length}</Button>
    <Button size="sm" disabled={!enabled||!selected.length} onClick={()=>void apply(selected.map(e=>({r:e.r,p:e.scores[0].p,qty:e.r.line!.quantity})))}>Подтвердить · {selected.length}</Button>
   </div>
   <p className="text-xs text-muted-foreground">Массовая сверка только при совпадении названия, единицы и уникального артикула с отличием в написании. Отмена доступна до выхода из вкладки.</p>
   <div className="mt-3 grid gap-3 xl:grid-cols-2">
    <div className="max-h-80 xl:max-h-[28rem] overflow-auto divide-y">
     {!visible.length&&<p>Нет подходящих строк</p>}
     {visible.map(e=><div key={e.id} className={"flex gap-2 p-2 "+(e===current?"bg-primary/10":"")}>
      {e.bulk&&<input type="checkbox" aria-label={"Выбрать "+e.r.name} disabled={!enabled} checked={checked.includes(e.id)} onChange={ev=>check(ev.target.checked?[...checked,e.id]:checked.filter(x=>x!==e.id))}/>}
      <button className="text-left w-full min-w-0 break-words" onClick={()=>pick(e.id)}><b>{e.r.name}</b><small className="block text-muted-foreground">{e.r.site} · {e.r.reason}</small></button>
     </div>)}
    </div>
    {current&&<Editor key={current.id+JSON.stringify(current.r)} entry={current} products={products} enabled={enabled} onApply={d=>void apply([d])}/>}
   </div>
  </details>}
 </div>
}

function Editor({entry,products,enabled,onApply}:{entry:Entry;products:Product[];enabled:boolean;onApply:(d:Decision)=>void}){
 const {r,parsed,editable,scores}=entry
 const [qty,setQty]=useState(String(r.line?.quantity??parsed?.qty??""))
 const [search,find]=useState("")
 const [id,pick]=useState(entry.bulk?scores[0].p.id:"")
 const [sent,ship]=useState("")
 const shipment=transit(r.requested||0,r.accepted||0,Number(sent.replace(",",".")))
 const options=search?products.filter(p=>key(label(p)).includes(key(search))):scores.map(s=>s.p)
 const p=options.find(p=>p.id===id)
 const n=Number(qty.replace(",","."))
 const valid=p&&uniqueProduct(p,products)&&unitKey(p.unit)&&(!entry.unit||unitKey(p.unit)===entry.unit)&&
    Number.isFinite(n)&&n>0&&(unitKey(p.unit)!=="шт"||Number.isInteger(n))
 const cls="block rounded border w-full bg-background p-2 my-1"
 return <aside className="min-w-0 break-words space-y-2 rounded-xl bg-muted/40 p-3">
  <Link className="text-primary underline" to={"/requests?request="+encodeURIComponent(r.id)}>{r.title}</Link>
  <p>{r.site} · {r.status}</p><b>{r.name}</b>
  <p>{r.reason}</p>
  {r.line&&<p>{r.line.article} · {r.line.quantity} {r.line.unit}</p>}
  {r.empty&&<p>В карточке {r.requested} {r.unit}. {parsed?"Из текста — "+parsed.name+" · "+parsed.qty+" "+parsed.unit:"Количество и товар уточните вручную."}</p>}
  {r.reason.includes("объём в пути")&&<>
   <label>Отгружено всего по накладной<input className={cls} value={sent} inputMode="decimal" onChange={e=>ship(e.target.value)}/></label>
   <p>Принято {r.accepted} из {r.requested} {r.unit}</p>
   <p>{shipment?"В пути "+shipment.road+" · ещё не отгружено "+shipment.remaining:"Проверьте количество по накладной."}</p>
   <small>Расчёт без записи. Сверьте движение в исходной заявке.</small>
  </>}
  {editable&&<>
   <label>Поиск в каталоге<input className={cls} value={search} onChange={e=>{find(e.target.value);pick("")}} placeholder="Название или артикул"/></label>
   <label>Карточка товара<select className={cls} value={id} onChange={e=>pick(e.target.value)}>
    <option value="">{options.length?"Выберите из "+options.length:"Нет совпадений"}</option>
    {options.map(x=><option key={x.id} value={x.id}>{label(x)}</option>)}
   </select></label>
   {p&&<p>{label(p)}{!uniqueProduct(p,products)?" · неоднозначная карточка":entry.unit&&unitKey(p.unit)!==entry.unit?" · единицы не совпадают":""}</p>}
   {r.empty&&<label>Количество для новой строки<input className={cls} value={qty} inputMode="decimal" onChange={e=>setQty(e.target.value)}/></label>}
   <small className="block">{r.empty?"Будет создана одна строка. Для нескольких товаров откройте заявку.":p&&key(p.article)?"Будут уточнены артикул и единица.":"Будут использованы название и единица из каталога."}</small>
   <Button size="sm" disabled={!valid||!enabled} onClick={()=>p&&onApply({r,p,qty:n})}>{r.empty?"Создать позицию":"Подтвердить связь"}</Button>
   <Link className="block text-primary underline" to="/warehouse">Проверить каталог на складе</Link>
  </>}
 </aside>
}
