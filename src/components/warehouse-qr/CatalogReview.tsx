import {useMemo,useState} from 'react'
import {useQuery,useQueryClient} from '@tanstack/react-query'
import {supabase} from '@/integrations/supabase/client'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {useUserPermissions} from '@/hooks/useUserPermissions'
import {warehouseRows} from '@/lib/simpleWarehouse'
import {matchCatalog,norm,type Product} from '@/lib/catalogReview'
import type {WhBalance,WhUnit,WhWarehouse} from './types'

type Unit=WhUnit & {request_item_id:string|null}
const labels=['Все','Одно совпадение','Несколько','Нет точного','Связано','Отложено']
export function CatalogReview({org,units,balances,products,warehouses,loading,failed,close}:{
 org:string;units:Unit[];balances:WhBalance[];products:Product[];warehouses:WhWarehouse[]
 loading:boolean;failed:boolean;close:()=>void
}){
 const client=useQueryClient()
 const {hasPermission}=useUserPermissions()
 const read=hasPermission('crm.requests')
 const [query,setQuery]=useState('')
 const [filter,setFilter]=useState(0)
 const [focus,setFocus]=useState('')
 const [choices,choose]=useState<Record<string,string>>({})
 const [later,defer]=useState<string[]>([])
 const [checked,check]=useState<Record<string,string>>({})
 const [busy,setBusy]=useState(false)
 const [message,report]=useState('')
 const ids=useMemo(()=>Array.from(new Set(units.flatMap(u=>u.request_item_id?[u.request_item_id]:[]))).sort(),[units])
 const source=useQuery({queryKey:['wh-qr','catalog-items',org,ids],enabled:read&&!!ids.length,queryFn:async()=>{
   const items=new Map<string,{name:string;article:string|null;unit:string|null}>()
   for(let i=0;i<ids.length;i+=80){
     const {data,error}=await supabase.from('request_items').select('id,name,article,unit').eq('organization_id',org).in('id',ids.slice(i,i+80))
     if(error)throw error
     for(const item of data)items.set(item.id,item)
   }
   return items
 }})
 const rows=useMemo(()=>{
   const places=new Map<string,string[]>()
   const names=new Map(warehouses.map(w=>[w.id,w.name]))
   for(const b of balances){
     if(b.quantity<=0)continue
     const list=places.get(b.unit_id)??[]
     list.push((names.get(b.warehouse_id)??'Склад')+' · '+b.quantity)
     places.set(b.unit_id,list)
   }
   return units.filter(u=>places.has(u.id)).map(u=>{
     const item=read?source.data?.get(u.request_item_id??''):undefined
     const match=matchCatalog(u,products,item)
     const state=u.product_id?4:later.includes(u.id)?5:match.exact.length===1?1:match.exact.length?2:3
     const location=places.get(u.id)!.join(' / ')
     const linked=products.find(p=>p.id===u.product_id)
     const search=norm([u.name,u.batch_number,u.serial_number,item?.article,location,linked?.article,...match.exact.map(p=>p.article)].join(' '))
     return {u,item,match,state,location,search,linked}
   })
 },[units,balances,products,warehouses,source.data,read,later])
 const shown=rows.filter(r=>(!filter||filter===r.state)&&r.search.includes(norm(query)))
 const current=shown.find(r=>r.u.id===focus)??shown[0]
 const batch=shown.filter(r=>r.state===1&&r.match.bulk&&checked[r.u.id]===r.match.exact[0].id)
 const refresh=()=>Promise.all(['wh-qr','request-warehouse-insight-v2'].map(k=>client.invalidateQueries({queryKey:[k]})))
 async function save(entries:{u:Unit;p:Product}[],bulk=false){
   if(!entries.length||busy)return
   if(!window.confirm('Подтвердить связи для всех мест хранения? Позиций: '+entries.length+'\n'+entries.map(({u,p})=>u.name+' → '+p.name+' · '+(p.article||'без артикула')).join('\n')))return
   setBusy(true);report('')
   let count=0
   try{
     const fresh=await client.fetchQuery<Product[]>({queryKey:['wh-qr','products',org],staleTime:0,
       queryFn:()=>warehouseRows<Product>((f,t)=>supabase.from('warehouse_products').select('id,name,unit,article,category,min_stock').eq('organization_id',org).order('id').range(f,t))})
     const items=read&&ids.length?await source.refetch({throwOnError:true}):null
     for(const {u,p} of entries){
       const itemId=u.request_item_id??''
       const item=items?.data?.get(itemId)
       const old=read?source.data?.get(itemId):undefined
       if(item?.article!==old?.article||item?.name!==old?.name||item?.unit!==old?.unit)break
       const snapshot=matchCatalog(u,fresh,item)
       const data=snapshot.options.find(candidate=>candidate.id===p.id)
       if(!data||data.name!==p.name||data.article!==p.article||data.unit!==p.unit||data.category!==p.category)break
       if(bulk&&(!snapshot.bulk||snapshot.exact[0]?.id!==p.id))break
       const update=supabase.from('warehouse_units').update({product_id:p.id})
         .eq('organization_id',org).eq('id',u.id).eq('name',u.name).eq('unit',u.unit).is('product_id',null)
       const result=await (itemId?update.eq('request_item_id',itemId):update.is('request_item_id',null)).select('id').single()
       if(result.error||!result.data)break
       count++
     }
   }catch{ /* Keep confirmed results when the network fails mid-batch. */ }
   finally{
     check({});choose({});await refresh().catch(()=>{})
     report('Подтверждено '+count+' из '+entries.length+(count!==entries.length?'. Остановлено. Обновите данные и проверьте доступ.':'.'))
     setBusy(false)
   }
 }
 const back=<Button disabled={busy} variant="outline" onClick={close}>← На склад</Button>
 if(failed||loading)return <div>{back}<p>{failed?'Не удалось загрузить склад':'Загрузка…'}</p><Button onClick={refresh}>Обновить</Button></div>
 const selected=current&&(choices[current.u.id]??(current.state===1&&!current.match.conflict?current.match.exact[0]?.id:''))
 const product=current?.match.options.find(p=>p.id===selected)
 return <div className="space-y-4 p-2">
  <div className="flex flex-wrap items-center gap-3">{back}<h1 className="text-xl font-semibold">Сверка номенклатуры</h1><Button variant="ghost" disabled={busy} onClick={refresh}>Обновить</Button></div>
  <p className="text-sm text-muted-foreground">Партии и единицы с остатком по всем складам. Одна связь действует во всех ячейках. Отложенные сохраняются до выхода из сверки.</p>
  {source.isError&&<p role="alert">Строки заявок недоступны. Проверьте документы вручную.</p>}
  <div className="grid grid-cols-2 lg:grid-cols-6 gap-2">{labels.map((label,i)=><button key={label} aria-pressed={filter===i} className={'text-left rounded-xl border p-3 '+(filter===i?'border-primary bg-primary/5 text-primary':'bg-card')} onClick={()=>{setFilter(i);check({});setFocus('')}}>{label}<b className="block text-xl">{i?rows.filter(r=>r.state===i).length:rows.length}</b></button>)}</div>
  <p role="status">{busy?'Сохранение…':message}</p>
  <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
   <section className="border rounded-xl bg-card min-w-0">
    <div className="p-3 space-y-2"><Input value={query} onChange={e=>{setQuery(e.target.value);check({})}} placeholder="Название, склад, партия или артикул"/>
    <Button disabled={busy||source.isFetching||source.isError||!batch.length} onClick={()=>save(batch.map(r=>({u:r.u,p:r.match.exact[0]})),true)}>Подтвердить выбранные · {batch.length}</Button>
    <p className="text-xs text-muted-foreground">Массовая сверка доступна при совпадении названия, единицы и уникального артикула заявки.</p></div>
    <div className="max-h-[46vh] lg:max-h-[60vh] overflow-auto">
    {!shown.length&&<p className="p-4">Нет подходящих позиций</p>}
    {shown.map(({u,state,location,item,match})=><div key={u.id} className={'flex items-center gap-2 p-3 border-t '+(current===undefined||current.u.id!==u.id?'':'bg-primary/5')}>
     {state===1&&match.bulk&&<input type="checkbox" aria-label={'Выбрать '+u.name} disabled={busy} checked={checked[u.id]===match.exact[0].id} onChange={e=>check({...checked,[u.id]:e.target.checked?match.exact[0].id:''})}/>}
     <button className="flex-1 text-left break-words min-w-0" onClick={()=>setFocus(u.id)}>{u.name} · {u.serial_number||u.batch_number||item?.article||u.unit}<small className="block text-muted-foreground">{location} {u.unit}</small><small className="text-primary">{labels[state]}</small></button>
    </div>)}</div>
   </section>
   {current&&<aside className="rounded-xl border bg-card p-4 space-y-4 min-w-0 break-words">
    <h2 className="font-semibold">{current.u.name} · {current.u.unit}</h2>
    <p>{current.location} {current.u.unit}</p>
    <p className="text-sm">Строка заявки · {current.item?[current.item.name,current.item.article,current.item.unit].filter(Boolean).join(' · '):source.isFetching?'Загрузка…':'Нет доступных данных'}</p>
    {current.u.product_id?<p>Связано · {current.linked?.name??'Карточка недоступна'} {current.linked?.article}</p>:<>
    <p className="rounded-lg bg-muted p-3 text-sm">{current.match.conflict?'Данные заявки расходятся с каталогом. Сверьте артикул и характеристики.':current.match.exact.length>1?'Возможные дубли. Проверьте категорию и артикул.':current.match.exact.length?'Совпали название и единица. Проверьте характеристики.':'Точного совпадения нет. Сначала показаны совпадения по артикулу, затем остальные товары с той же единицей.'}</p>
    <label className="block">Карточка каталога<select className="block w-full rounded-md border p-2 bg-background" value={selected||''} onChange={e=>choose({...choices,[current.u.id]:e.target.value})}>
    <option value="">Выберите карточку</option>{current.match.options.map(p=><option key={p.id} value={p.id}>{[p.name,p.article,p.category,p.unit].filter(Boolean).join(' · ')}</option>)}</select></label>
    <p className="text-sm text-muted-foreground">Количество и история движения сохранятся. Для единственного точного совпадения замена товара заблокирована для защиты резервов.</p>
    <div className="flex flex-wrap gap-2"><Button disabled={!product||busy||source.isFetching} onClick={()=>product&&save([{u:current.u,p:product}])}>Подтвердить связь</Button>
    <Button disabled={busy} variant="outline" onClick={()=>defer(current.state===5?later.filter(id=>id!==current.u.id):[...later,current.u.id])}>{current.state===5?'Вернуть к сверке':'Отложить'}</Button></div></>}
   </aside>}
  </div>
 </div>
}
