/** Display-only normalization. Nothing extracted by AI is committed to the request. */
const object=(value:unknown):Record<string,unknown>=>value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:{};
const txt=(value:unknown,max=500)=>typeof value==="string"?value.trim().slice(0,max):"";
const num=(value:unknown)=>{
 if(typeof value==="number"&&Number.isFinite(value)&&value>=0)return String(value);
 if(typeof value==="string"&&/^\d{1,15}(?:\.\d{1,6})?$/.test(value.trim()))return value.trim();
 return "";
};
export function previewMailDocument(value:unknown){
 const d=object(value);
 return {supplier:txt(d.contractor),invoiceNumber:txt(d.invoice_number,200),amount:num(d.amount),currency:txt(d.currency,12),terms:txt(d.terms,2000),
  items:(Array.isArray(d.items)?d.items:[]).slice(0,100).map(item=>{const r=object(item);return {name:txt(r.name),article:txt(r.article,200),quantity:num(r.quantity),unit:txt(r.unit,40),price:num(r.unit_price??r.price)};}).filter(r=>r.name||r.article)};
}
