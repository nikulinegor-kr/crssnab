import { describe,expect,test } from "bun:test";
import { DEFAULT_SIGNATURE,gmailMime,latestPurchaseDate,mailDraft,validEmail,supplierReplies,supplierReplyStatus,freshReplyCount,overdueSupplierRequests } from "../supabase/functions/_shared/procurementMail";
import { allocateNeeds } from "../supabase/functions/_shared/procurementPlanning";
describe("procurement mail",()=>{
 test("drafts contain only requested signature and line fields",()=>{
  const q=mailDraft("quote",[{name:"Цепи",article:"A-1",quantity:2,unit:"шт"}],DEFAULT_SIGNATURE);
  expect(q.body).toContain("Цепи | A-1 | шт | 2");expect(q.body).toContain("условий оплаты");
  expect(q.body.endsWith(DEFAULT_SIGNATURE)).toBe(true);
  expect(mailDraft("invoice",[],DEFAULT_SIGNATURE).body).toContain("выставить счёт");
 });
 test("MIME carries a PDF and rejects header injection",()=>{
  const raw=gmailMime("Запрос КП","supplier@example.com","Текст",new TextEncoder().encode("%PDF-test"),"crss_abc-123","sender@example.com");
  const mime=atob(raw.replace(/-/g,"+").replace(/_/g,"/"));
  expect(mime).toContain("application/pdf");expect(mime).toContain(btoa("%PDF-test"));
  expect(()=>gmailMime("x\r\nBcc: bad","supplier@example.com","",new Uint8Array(),"crss_abc","sender@example.com")).toThrow();
  expect(validEmail("a@b.ru\nBcc:x")).toBe(false);
 });
 test("purchase dates use calendar days and reject invalid input",()=>{
  expect(latestPurchaseDate("2028-03-01",2)).toBe("2028-02-28");
  expect(latestPurchaseDate("2027-02-30",1)).toBeNull();
  expect(latestPurchaseDate("2027-01-01",-1)).toBeNull();
 });
});
describe("planned stock",()=>{
 test("local demand is protected before transfers and stock is not double counted",()=>{
  const needs=[
   {id:"1",object_id:"a",product_id:"p",quantity:8,needed_by:"2027-01-01",lead_days:2},
   {id:"2",object_id:"b",product_id:"p",quantity:4,needed_by:"2027-01-02",lead_days:2},
   {id:"3",object_id:"c",product_id:"p",quantity:4,needed_by:"2027-01-03",lead_days:2}];
  const stock=[{product_id:"p",warehouse_id:"w",object_id:"b",warehouse_name:"B",available:10}];
  const rows=allocateNeeds(needs,stock,[{id:"wa",object_id:"a"},{id:"wb",object_id:"b"},{id:"wc",object_id:"c"}]);
  expect(rows.map(r=>[r.local,r.missing])).toEqual([[0,2],[4,0],[0,4]]);
  expect(rows[0].moves[0].qty).toBe(6);expect(stock[0].available).toBe(10);
 });
 test("ambiguous destination does not propose a transfer",()=>{
  const rows=allocateNeeds([{id:"1",object_id:"a",product_id:"p",quantity:2,needed_by:"2027-01-01",lead_days:0}],
   [{product_id:"p",warehouse_id:"w",object_id:"b",warehouse_name:"B",available:3}],
   [{id:"a1",object_id:"a"},{id:"a2",object_id:"a"}]);
  expect(rows[0].moves).toHaveLength(0);expect(rows[0].missing).toBe(2);
 });
});
import { stockCoversRequest } from "../supabase/functions/_shared/procurementPlanning";
test("stock coverage requires exact matches, matching units and sufficient unreserved stock",()=>{
 const row={match_count:1,product_id:"p",quantity:3,unit:"шт",product_unit:"шт",warehouses:[{available:3}]};
 expect(stockCoversRequest([row])).toBe(true);
 expect(stockCoversRequest([{...row,match_count:2}])).toBe(false);
 expect(stockCoversRequest([{...row,product_unit:"м"}])).toBe(false);
 expect(stockCoversRequest([{...row,warehouses:[{available:2}]}])).toBe(false);
 expect(stockCoversRequest(null)).toBe(false);
});
test("repeated product lines cannot reuse the same stock",()=>{
 const row={match_count:1,product_id:"p",quantity:2,unit:"шт",product_unit:"шт",warehouses:[{available:3}]};
 expect(stockCoversRequest([row,row])).toBe(false);
});

test("supplier replies exclude original, sent copies, drafts, old mail and unexpected senders",()=>{
 const message=(id:string,from:string,internalDate:string,labelIds:string[]=[])=>({id,internalDate,labelIds,payload:{headers:[{name:"From",value:from}]}});
 const result=supplierReplies([
  message("original","sales@example.com","2000"),
  message("sent","sales@example.com","2000",["SENT"]),
  message("draft","sales@example.com","2000",["DRAFT"]),
  message("old","sales@example.com","999"),
  message("other","someone@example.com","3000"),
  message("reply","Sales <SALES@example.com>","3000")
 ],"sales@example.com","original",new Date(1000).toISOString());
 expect(result.map(m=>m.id)).toEqual(["reply"]);
});
test("unknown reply check is never counted as overdue",()=>{
 const sent=new Date(0).toISOString();
 expect(supplierReplyStatus(null,sent,200000000)).toBe("unchecked");
 expect(supplierReplyStatus(0,sent,47*3600000)).toBe("waiting");
 expect(supplierReplyStatus(0,sent,48*3600000)).toBe("overdue");
 expect(supplierReplyStatus(2,sent,200000000)).toBe("replied");
 expect(validEmail("a@x.ru,b@y.ru")).toBe(false);
});

test("only fresh verified reply observations can trigger an overdue action",()=>{
 const now=Date.parse("2026-12-31T12:00:00Z"), checked=new Date(now-60000).toISOString();
 const row={reply_count:0,reply_checked_at:checked,reply_check_error:false};
 expect(freshReplyCount(row,now)).toBe(0);
 expect(freshReplyCount({...row,reply_check_error:true},now)).toBeNull();
 expect(freshReplyCount({...row,reply_checked_at:new Date(now-3*3600000).toISOString()},now)).toBeNull();
 const base={...row,id:"a",request_ids:["r"],supplier_id:"s",kind:"quote" as const,state:"sent",sent_at:new Date(now-3*86400000).toISOString(),created_at:new Date(now-3*86400000).toISOString()};
 expect(overdueSupplierRequests([base],"r",now)).toBe(1);
 expect(overdueSupplierRequests([base],"other",now)).toBe(0);
 expect(overdueSupplierRequests([base,{...base,id:"b",created_at:checked,reply_count:1}],"r",now)).toBe(0);
 expect(overdueSupplierRequests([base,{...base,id:"b",created_at:checked,state:"unknown"}],"r",now)).toBe(0);
 expect(overdueSupplierRequests([{...base,reply_check_error:true}],"r",now)).toBe(0);
});
