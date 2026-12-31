import { expect,test } from "bun:test";
import { previewMailDocument } from "../src/lib/mailRecognitionPreview";
test("document preview does not fill missing price, currency or quantity and preserves leading zeros",()=>{
 const d=previewMailDocument({contractor:"Supplier",invoice_number:"00123",amount:"12.30",items:[{article:"0001",name:"Part",unit_price:"2.50"},{name:"Other",quantity:null}]});
 expect(d.invoiceNumber).toBe("00123");expect(d.amount).toBe("12.30");expect(d.currency).toBe("");
 expect(d.items[0]).toEqual({name:"Part",article:"0001",quantity:"",unit:"",price:"2.50"});
 expect(d.items[1].quantity).toBe("");expect(d.items[1].price).toBe("");
 expect(previewMailDocument({amount:-5,items:[null,3]}).items).toHaveLength(0);
});
