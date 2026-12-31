import { searchSources } from "./procurementAgent.ts";

export type SupplierMatch = "exact" | "possible" | "unsuitable" | "unknown";
export type SupplierFinding = {
 id:string; name:string|null; country:string|null; city:string|null; manufacturer:string|null;
 article:string|null; specs:string|null; price:number|null; currency:string|null; unit:string|null;
 payment?:string|null; availability:string|null; delivery:string|null; shipping:string|null; phone:string|null; email:string|null;
 website:string|null; sourceUrl:string; checkedAt:string; match:SupplierMatch; reason:string|null;
};
const fields = ["name","country","city","manufacturer","article","specs","currency","unit","availability","payment","delivery","shipping","phone","email","website","sourceUrl","reason"] as const;
export const findingSchema = {
 type:"object", additionalProperties:false, properties:{
  offers:{type:"array",items:{type:"object",additionalProperties:false,properties:{
   ...Object.fromEntries(fields.map(k=>[k,{type:["string","null"]}])),
   price:{type:["number","null"]},match:{type:"string",enum:["exact","possible","unsuitable","unknown"]}
  },required:[...fields,"price","match"]}}
 },required:["offers"]
};
export function normalizeFindings(value:unknown, output:unknown, checkedAt:string, makeId:()=>string=()=>crypto.randomUUID()):SupplierFinding[] {
 const sources=new Set(searchSources(output).map(s=>s.url));
 if(!value || typeof value!=="object" || !Array.isArray((value as any).offers)) return [];
 return (value as any).offers.slice(0,10).flatMap((o:any)=>{
  if(!o || typeof o.sourceUrl!=="string")return [];
  let url:string;
  try { const u=new URL(o.sourceUrl); if(u.protocol!=="https:"||u.username||u.password)return []; url=u.href; }catch{return [];}
  if(!sources.has(url))return [];
  const clean=Object.fromEntries(fields.map(k=>[k,typeof o[k]==="string"&&o[k].trim()?o[k].trim().slice(0,1200):null]));
  const safeWebsite=(v:unknown)=>{try{const u=new URL(String(v));return u.protocol==="https:"&&!u.username&&!u.password?u.href:null;}catch{return null;}};
  return [{...clean,id:makeId(),sourceUrl:url,website:safeWebsite(clean.website),
   price:typeof o.price==="number"&&Number.isFinite(o.price)&&o.price>=0?o.price:null,
   match:["exact","possible","unsuitable","unknown"].includes(o.match)?o.match:"unknown",checkedAt} as SupplierFinding];
 });
}
export function procurementStage(result:any, status:string, step:number):string {
 if(status==="queued"||status==="running")return step===0?"Анализ заявки":step===1?"Поиск поставщиков":"Подготовка запроса КП";
 if(status==="failed")return "Требуется проверка";
 if(status==="cancelled")return "Отменено";
 if(result?.workflowStage)return result.workflowStage;
 if(result?.analysis?.questions?.length)return "Требуется уточнение";
 if(result?.search?.offers?.length||result?.search?.sources?.length)return "Предложения найдены";
 return "Анализ заявки";
}
export function findingOffer(f:SupplierFinding) {
 return {id:f.id,supplier:f.name||new URL(f.sourceUrl).hostname,total:null,currency:f.currency||"",rate:null,
  terms:[f.price!==null?`Цена за единицу: ${f.price} ${f.currency||""} / ${f.unit||"не указана"}`:"",
   f.payment?`Оплата: ${f.payment}`:"",f.delivery?`Срок: ${f.delivery}`:"",f.shipping?`Доставка: ${f.shipping}`:"",`Источник: ${f.sourceUrl}`,
   `Проверено поиском: ${f.checkedAt.slice(0,10)}`].filter(Boolean).join("; "),
  destination:"",basket:f.specs||f.article||"Предложение из поиска"};
}
