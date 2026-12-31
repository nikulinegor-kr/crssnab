import { expect, test } from "bun:test";
import { normalizeFindings, findingOffer, procurementStage } from "../supabase/functions/_shared/procurementWorkspace";

const output=[{type:"message",content:[{annotations:[{type:"url_citation",url:"https://supplier.example/cat160",title:"CAT160"}]}]}];
test("only cited HTTPS offers are retained, missing facts stay unknown",()=>{
 const offers=normalizeFindings({offers:[
  {name:"Поставщик",sourceUrl:"https://supplier.example/cat160",price:1200,currency:"RUB",match:"possible"},
  {name:"Без источника",sourceUrl:"https://other.example/",price:10,match:"exact"},
  {sourceUrl:"http://supplier.example/cat160",price:1}
 ]},output,"2026-12-30T00:00:00Z",()=>"id");
 expect(offers).toHaveLength(1);
 expect(offers[0].city).toBeNull();
 expect(offers[0].match).toBe("possible");
 expect(findingOffer(offers[0]).terms).toContain("https://supplier.example/cat160");
});
test("invalid prices and matches are not presented as verified",()=>{
 const [offer]=normalizeFindings({offers:[{sourceUrl:"https://supplier.example/cat160",price:-10,match:"certain"}]},output,"2026-12-30",()=>"id");
 expect(offer.price).toBeNull();
 expect(offer.match).toBe("unknown");
});
test("completed task does not imply completed procurement",()=>{
 expect(procurementStage({search:{offers:[{}]}},"completed",3)).toBe("Предложения найдены");
 expect(procurementStage({workflowStage:"Ожидаются ответы"},"completed",3)).toBe("Ожидаются ответы");
});
