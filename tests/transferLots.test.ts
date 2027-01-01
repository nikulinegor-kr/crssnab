import {test,expect} from 'bun:test'
import {availableLots,distribute,validQuantity,type Pool} from '../src/lib/transferLots'
const site={id:'s',object_id:'other',name:'Склад'}
const item={id:'x',kind:'batch' as const,name:'Фильтр',product_id:null,unit:'шт',serial_number:null,batch_number:null,qr_token:'',created_at:''}
const balance={id:'a',warehouse_id:'s',unit_id:'x',quantity:8,cell_id:null}
const product={id:'p',name:'фильтр',unit:'шт'}
const pool:Pool={sites:[site],catalog:[product],units:[item],balances:[balance],holds:[{balance_id:'a',qty:3}]}
const lots=(data:Partial<Pool>={})=>availableLots({...pool,...data},'p','local','request','шт')
test('held first cell blocks later cells regardless of response order',()=>{
 const [row]=lots({balances:[{...balance,id:'b'},balance]})
 expect(row.free).toBe(5)
 expect(validQuantity(row,6)).toBe(false)
 expect(validQuantity(row,NaN)).toBe(false)
 expect(distribute([row],4)[row.id]).toBe('4')
})
test('no ambiguous, self-received, foreign or incompatible goods',()=>{
 expect(lots({catalog:[product,{...product,id:'q'}]})).toHaveLength(0)
 for(const change of [{source_request_id:'request'},{unit:'кг'},{product_id:'q'}])
   expect(lots({units:[{...item,...change}]})).toHaveLength(0)
})
test('local and unassigned stock excluded; individual items cannot split',()=>{
 for(const object_id of [null,'local'])expect(distribute(lots({sites:[{...site,object_id}]}),8)).toEqual({})
 const [one]=lots({units:[{...item,kind:'item'}]})
 expect(validQuantity(one,0.5)).toBe(false)
 expect(distribute([one],8)[one.id]).toBe('1')
})
test('two sources allocate the shortage once',()=>{
 const rows=lots({sites:[site,{...site,id:'t'}],balances:[balance,{...balance,id:'b',warehouse_id:'t',quantity:2}]})
 expect(Object.values(distribute(rows,6))).toEqual(['5','1'])
 expect(Object.values(distribute(rows,8))).toEqual(['5','2'])
})
