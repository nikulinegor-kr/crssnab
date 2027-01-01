import {useState} from 'react'
import {useQuery,useQueryClient} from '@tanstack/react-query'
import {supabase} from '@/integrations/supabase/client'
import {warehouseRows} from '@/lib/simpleWarehouse'
import type {calculateCoverage} from '@/lib/requestSupply'
import {availableLots,clean,distribute,validQuantity,type Pool,type Lot} from '@/lib/transferLots'
import {OperationDialog} from './warehouse-qr/OperationDialog'
import {Button} from './ui/button'

async function fetchPool(org:string):Promise<Pool>{
 const {data:{user}}=await supabase.auth.getUser()
 if(!user)throw Error('Требуется вход')
 const access=await supabase.rpc('user_can_use_qr_warehouse',{_user:user.id,_org:org})
 if(access.error||!access.data)throw Error('Нет доступа к операциям склада')
 const [sites,units,balances,holds,catalog]=await Promise.all([
   warehouseRows<Pool['sites'][number]>((f,t)=>supabase.from('warehouses').select('id,name,object_id').eq('organization_id',org).is('archived_at',null).order('id').range(f,t)),
   warehouseRows<Pool['units'][number]>((f,t)=>supabase.from('warehouse_units').select('id,kind,name,product_id,source_request_id,serial_number,batch_number,unit,created_at').eq('organization_id',org).order('id').range(f,t)),
   warehouseRows<Pool['balances'][number]>((f,t)=>supabase.from('warehouse_balances').select('id,unit_id,warehouse_id,cell_id,quantity').eq('organization_id',org).gt('quantity',0).order('id').range(f,t)),
   warehouseRows<Pool['holds'][number]>((f,t)=>supabase.from('request_supply_links').select('balance_id,qty').eq('organization_id',org).is('released_at',null).not('balance_id','is',null).order('id').range(f,t)),
   warehouseRows<Pool['catalog'][number]>((f,t)=>supabase.from('warehouse_products').select('id,name,unit').eq('organization_id',org).order('id').range(f,t))
 ])
 return {sites,units,balances,holds,catalog}
}
type Row=ReturnType<typeof calculateCoverage>[number]
type Props={org:string;request:string;verify:()=>Promise<void>}
export function RequestTransfers({rows,...props}:Props&{rows:Row[]}){
 const [open,setOpen]=useState(false)
 const pool=useQuery({queryKey:['wh-qr','transfer-lots',props.org],enabled:open,queryFn:()=>fetchPool(props.org),retry:false})
 const eligible=rows.filter(r=>r.gap>0&&r.reserve===r.held&&!r.issue&&r.lineId&&r.plan&&r.item.product_id&&r.item.object_id&&
   rows.filter(x=>x.item.product_id===r.item.product_id).length===1)
 return <details onToggle={e=>setOpen(e.currentTarget.open)} className="rounded-xl border p-3">
  <summary className="cursor-pointer font-medium">Перемещения между объектами · {eligible.length}</summary>
  {open&&<>
   <p className="my-2 text-xs text-muted-foreground">Только исправные партии ТМЦ. Расчёт не суммируется с предложениями старого складского учёта. Для подбора нужна отдельная строка заявки с однозначным товаром и дефицитом, без резерва старого склада.</p>
   <Button type="button" variant="outline" size="sm" disabled={pool.isFetching} onClick={()=>void pool.refetch()}>Обновить партии</Button>
   {pool.isError?<p role="alert">Не удалось проверить доступ или остатки. Повторите загрузку.</p>:!pool.data?<p>Проверяем партии…</p>:<>
    {pool.data.sites.some(s=>!s.object_id)&&<details className="my-2 text-amber-700"><summary className="cursor-pointer">Без объекта · исключено складов: {pool.data.sites.filter(s=>!s.object_id).length}</summary>
     {pool.data.sites.filter(s=>!s.object_id).map(s=><p key={s.id}>{s.name} · строк с остатком: {pool.data!.balances.filter(b=>b.warehouse_id===s.id).length}</p>)}<a className="underline" href="/warehouse">Проверить склады</a></details>}
    {!eligible.length&&<p>Нет подходящих строк. Проверьте обеспечение и сопоставление с каталогом.</p>}
    {eligible.map(row=><TransferLine key={row.lineId} {...props} row={row} pool={pool.data!}/>)}
   </>}
  </>}
 </details>
}

function TransferLine({row,org,request,pool,verify}:Props&{row:Row;pool:Pool}){
 const qc=useQueryClient()
 const [destination,setDestination]=useState('')
 const [custom,setCustom]=useState<Record<string,string>|null>(null)
 const [selected,select]=useState<{lot:Lot;qty:number;target:string;check:()=>Promise<void>}|null>(null)
 const [notice,setNotice]=useState('')
 const {item}=row
 const object=item.object_id!,unit=item.unit!,product=item.product_id!
 const targets=pool.sites.filter(s=>s.object_id===object)
 const target=destination||targets[0]?.id||''
 const lots=availableLots(pool,product,object,request,unit)
 const sources=lots.filter(l=>l.site.object_id&&!l.local)
 const local=clean(lots.filter(l=>l.local).reduce((sum,l)=>sum+l.free,0))
 const need=Math.max(0,clean(Math.min(row.gap-local,row.plan!.shortage)))
 const picks=custom??distribute(sources,need)
 const qty=(l:Lot)=>Number((picks[l.id]||'0').replace(',','.'))
 const total=clean(sources.reduce((v,l)=>v+qty(l),0))
 const valid=total<=need&&sources.every(l=>validQuantity(l,qty(l)))&&targets.some(t=>t.id===target)
 function review(lot:Lot){
   const n=qty(lot)
   select({lot,qty:n,target,check:async()=>{
     await verify()
     const fresh=await fetchPool(org)
     const current=availableLots(fresh,product,object,request,unit)
     const source=current.find(s=>s.id===lot.id)
     if(!source||source.item.kind!==lot.item.kind||source.site.object_id!==lot.site.object_id||source.free<n||
        !fresh.sites.some(s=>s.id===target&&s.object_id===object)||
        clean(current.filter(l=>l.local).reduce((v,l)=>v+l.free,0))!==local){
       await qc.invalidateQueries({queryKey:['wh-qr','transfer-lots',org]})
       throw Error('Остатки или маршрут изменились. Повторите подбор')
     }
   }})
 }
 return <div className="mt-3 space-y-2 border-t pt-3">
  <strong>{item.name} · нужно {row.q} {unit}</strong>
  <p>Резерв заявки · {row.reserve} · Дефицит · {row.gap} {unit}</p>
  {local>0&&<p>На объекте свободно ТМЦ · {local} {unit}. Сначала проверьте резерв ниже.</p>}
  <div className="rounded-lg bg-primary/5 p-3 text-primary" aria-live="polite">
   {valid?<><b>Переместить · {total} {unit}</b><p>Останется закупить после использования местных остатков и перемещения · {clean(need-total)} {unit}</p></>:!targets.length?'Нет склада получателя на объекте':'Проверьте количество и склад. Максимум для перемещения: '+need+' '+unit}
  </div>
  <label className="block">Получатель<select className="block w-full rounded border bg-background p-2" value={target} onChange={e=>setDestination(e.target.value)}>
    {targets.map(t=><option value={t.id} key={t.id}>{t.name}</option>)}</select></label>
  {!!sources.length?<Button type="button" size="sm" variant="outline" onClick={()=>setCustom(null)}>Подобрать количество</Button>:<p>Подходящих партий на других объектах нет.</p>}
  {sources.map(l=><div key={l.id} className="space-y-1 rounded-lg border p-2">
    <b>{l.site.name} · {l.item.batch_number||l.item.serial_number||l.item.name}</b>
    <p>В наличии {l.total} · резерв {l.reserved} · доступно для переноса {l.free} {unit}</p>
    <div className="flex flex-wrap items-center gap-2"><input aria-label={'Взять со склада '+l.site.name} className="w-24 rounded border p-2" type="number" min="0" step={l.item.kind==='item'?1:'any'} max={Math.min(need,l.free)} value={picks[l.id]??'0'} disabled={!l.free||!need} onChange={e=>setCustom({...picks,[l.id]:e.target.value})}/>
    <Button type="button" size="sm" disabled={!valid||!qty(l)} onClick={()=>review(l)}>Проверить перемещение</Button></div>
  </div>)}
  <p className="text-xs text-muted-foreground">Проводите по одной партии после фактического перемещения. До резервирования на складе получателя дефицит заявки сохраняется.</p>
  <p role="status">{notice}</p>
  {selected&&<OperationDialog open orgId={org} type="move" unit={{...selected.lot.item,qr_token:''}}
    fromWarehouseId={selected.lot.site.id} warehouses={pool.sites.filter(s=>s.id===selected.lot.site.id||s.id===selected.target)}
    balances={pool.balances.filter(b=>b.unit_id===selected.lot.item.id&&b.warehouse_id===selected.lot.site.id)}
    onOpenChange={open=>{if(!open)select(null)}} proposal={{target:selected.target,qty:selected.qty,verify:selected.check,done:()=>{
      setCustom(null);setNotice('Перемещение проведено. Зарезервируйте партию в разделе «Заказы и резерв ТМЦ».')
      void qc.invalidateQueries({queryKey:['request-warehouse-insight-v2',org]})
    }}}/>}
 </div>
}
