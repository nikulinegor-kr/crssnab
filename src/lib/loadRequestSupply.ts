import type { SupplyOptions } from "./requestSupply";
import { supabase } from "@/integrations/supabase/client";

export async function loadRequestSupply(organizationId:string,requestId:string){
   const id=requestId;
   const [s,r,i,m,b]=await Promise.all([
    supabase.rpc("request_warehouse_insight",{_request:id}),
    supabase.from("requests").select("object_id,archived,status,actual_arrival_date,reserve_on_warehouse,product_id").eq("organization_id",organizationId).eq("id",id).single(),
    supabase.from("request_items").select("id,article,name,quantity,unit,price",{count:"exact"}).eq("organization_id",organizationId).eq("request_id",id),
    supabase.from("stock_movements").select("product_id,warehouse_id,type,quantity",{count:"exact"}).eq("organization_id",organizationId).eq("request_id",id).in("type",["RESERVE","UNRESERVE","IN_TRANSIT"]),
    supabase.from("warehouse_receipt_batch_lines").select("request_item_id,accepted_qty,unit,warehouse_receipt_batches!inner(request_id)",{count:"exact"}).eq("organization_id",organizationId).eq("warehouse_receipt_batches.organization_id",organizationId).eq("warehouse_receipt_batches.request_id",id)
   ]);
   if(s.error||r.error||i.error||m.error||b.error||[i,m,b].some(x=>x.count!==x.data?.length))throw new Error("Неполные данные склада");
   const options=await (supabase as any).rpc("request_supply_options",{p_request:id});
   if(options.error)throw options.error;
   return {objectId:r.data.object_id,archived:r.data.archived,stock:s.data,snap:{options:options.data as SupplyOptions,items:i.data,moves:m.data,receipts:b.data,status:r.data.status,arrived:!!r.data.actual_arrival_date,reserved:!!r.data.reserve_on_warehouse,product:r.data.product_id}};
}
