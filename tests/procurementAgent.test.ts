import { test, expect } from "bun:test";
import { publicProductQuery, searchSources, completedSearch, rfqDraft } from "../supabase/functions/_shared/procurementAgent";
import { validProcurementWav } from "../supabase/functions/_shared/procurementAudio";
test("public search rejects obvious private identifiers and links",()=>{
 expect(publicProductQuery("Цепи противоскольжения CAT160")).toBe("Цепи противоскольжения CAT160");
 for(const q of ["ИНН 1234567890","https://internal.test","a@example.com","счёт №123",""]) expect(publicProductQuery(q)).toBeNull();
});
test("only HTTPS citations from actual output messages are shown",()=>{
 expect(searchSources([{type:"message",content:[{annotations:[
  {type:"url_citation",url:"https://supplier.example/catalog",title:"Каталог"},
  {type:"url_citation",url:"http://internal.example",title:"Нет"},
  {type:"url_citation",url:"https://supplier.example/catalog",title:"Каталог"}
 ]}]}])).toEqual([{url:"https://supplier.example/catalog",title:"Каталог"}]);
 expect(searchSources([{type:"text",url:"https://fake.example"}])).toEqual([]);
});
test("search requires completed text and citations",()=>{
 const output=[{type:"message",content:[{type:"output_text",text:"Каталог",annotations:[{type:"url_citation",url:"https://supplier.example/catalog",title:"Каталог"}]}]}];
 expect(completedSearch("incomplete",output)).toBeNull();
 expect(completedSearch("completed",[])).toBeNull();
 expect(completedSearch("completed",[{type:"message",content:[{type:"output_text",text:"Без источника"}]}])).toBeNull();
 expect(completedSearch("completed",output)).toEqual({text:"Каталог",sources:[{url:"https://supplier.example/catalog",title:"Каталог"}]});
});
test("structured responses can cite completed web-search sources without inline annotations",()=>{
 const output=[{type:"web_search_call",status:"completed",action:{type:"search",sources:[{url:"https://supplier.example/product"},{url:"http://unsafe.example"}]}},
 {type:"message",content:[{type:"output_text",text:'{"offers":[]}'}]}];
 expect(completedSearch("completed",output)?.sources).toEqual([{url:"https://supplier.example/product",title:"supplier.example"}]);
});
test("RFQ is a draft with no sending action",()=>{
 expect(rfqDraft("Цепи",2,"шт.")).toContain("Цепи в количестве 2 шт.");
});
test("audio accepts only bounded canonical PCM WAV",()=>{
 const bytes=new Uint8Array(46), view=new DataView(bytes.buffer);
 const tag=(offset:number,s:string)=>{for(let i=0;i<s.length;i++)bytes[offset+i]=s.charCodeAt(i);};
 tag(0,"RIFF");view.setUint32(4,38,true);tag(8,"WAVE");tag(12,"fmt ");view.setUint32(16,16,true);
 view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,16000,true);view.setUint32(28,32000,true);
 view.setUint16(32,2,true);view.setUint16(34,16,true);tag(36,"data");view.setUint32(40,2,true);
 expect(validProcurementWav(bytes)).toBe(true);
 view.setUint16(22,2,true);expect(validProcurementWav(bytes)).toBe(false);
 expect(validProcurementWav(new Uint8Array(1920046))).toBe(false);
});
