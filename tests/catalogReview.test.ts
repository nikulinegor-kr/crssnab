import {test,expect} from "bun:test"
import {matchCatalog} from "../src/lib/catalogReview"
const a={id:"a",name:"Фильтр",article:"F-01",unit:"шт",category:null}
const b={...a,id:"b",article:"F-02"}
test("Only a unique, consistent source qualifies for batch review",()=>{
 expect(matchCatalog({...a,name:" фильтр "},[a],a).bulk).toBe(true)
 for(const source of [undefined,b,{...a,article:null},{...a,unit:"кг"}])
   expect(matchCatalog(a,[a],source).bulk).toBe(false)
})
test("Duplicates and repeated articles are never bulk-linked",()=>{
 expect(matchCatalog(a,[a,b],a).exact.length).toBe(2)
 expect(matchCatalog(a,[a,b],a).bulk).toBe(false)
 expect(matchCatalog(a,[a,{...a,id:"c",name:"Другой"}],a).bulk).toBe(false)
})
test("Rank article suggestions without mixing units or overriding a unique supply match",()=>{
 expect(matchCatalog({...a,name:"Иное"},[a,b],b).options[0]).toBe(b)
 expect(matchCatalog(a,[a,{...b,name:"Иное"}],b).options).toEqual([a])
 expect(matchCatalog(a,[{...b,unit:"кг"}],a).options).toEqual([])
})
