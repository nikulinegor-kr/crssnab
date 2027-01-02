import {test,expect} from "bun:test"
import {parseNeed,proposal,transit,uniqueProduct} from "../src/lib/reviewProposal"
const p={id:"p",article:"LF-9009",name:"Фильтр",unit:"шт"}
const r={id:"r",title:"Фильтр",name:"Фильтр",siteId:"s",site:"Участок",status:"В работе",reason:"Нет точного совпадения в каталоге",line:{id:"a",name:"Фильтр",quantity:2,unit:"шт",article:"LF9009",request_id:"r",price:0}}
test("parse explicit quantities only",()=>{
 expect(parseNeed("Щит 8.6.5 — 4 шт.")).toEqual({name:"Щит 8.6.5",qty:4,unit:"шт"})
 expect(parseNeed("Краска 2,5 кг")?.qty).toBe(2.5)
 for(const s of ["Фильтр LF-9009","Краска 5 л и масло 3 л","Болт 0 шт","Кран 25Т-01"])expect(parseNeed(s)).toBe(null)
})
test("strict bulk matching",()=>{
 expect(proposal(r,[p]).bulk).toBe(true)
 expect(proposal({...r,status:"Счёт в Бухгалтерии"},[p]).editable).toBe(false)
 expect(proposal({...r,line:{...r.line,article:null}},[p]).bulk).toBe(false)
 expect(proposal(r,[{...p,unit:"кг"}]).bulk).toBe(false)
 expect(proposal(r,[p,p]).bulk).toBe(false)
 expect(uniqueProduct(p,[p,p])).toBe(false)
 expect(proposal({...r,name:"Фильтр другой"},[p]).bulk).toBe(false)
})
test("delivery reconciliation excludes received volume",()=>{
 expect(transit(100,20,80)).toEqual({road:60,remaining:20})
 for(const q of [19,101,NaN])expect(transit(100,20,q)).toBe(null)
})
