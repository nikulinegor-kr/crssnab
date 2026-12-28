import { Decimal, dec, zero } from "./decimal.ts";
type RecordData = Record<string, any>;
const optional = (v: unknown): Decimal | null => v === null || v === undefined ? null : dec(v);
const money = (v: Decimal | null) => v?.fixed() ?? null;
const list = (v: unknown): RecordData[] => {
  if(!Array.isArray(v))return [];
  if(v.length>2000 || v.some(x=>!x || typeof x!=="object" || Array.isArray(x)))throw new Error("Некорректный список строк.");
  return v;
};
const sum = (xs: Decimal[]) => xs.reduce((a,b)=>a.add(b),zero());

export function validateInvoice(data: RecordData) {
  const errors:string[]=[], warnings:string[]=[], lines:RecordData[]=[];
  if(!data.currency)errors.push("currency is required");
  const mode=data.tax?.mode??"unknown";
  let rate:Decimal|null=null;
  try { const v=optional(data.tax?.rate); rate=v?.div(dec(100))??null; } catch { errors.push("tax.rate is invalid"); }
  if(["vat","vat_zero"].includes(mode)&&!rate)errors.push("tax.rate is required for VAT mode");
  if(mode==="unknown")warnings.push("tax regime or VAT rate is unknown");
  const source:Record<string,Decimal|null>={};
  for(const k of ["net","vat","gross"]) {
    try { source[k]=optional(data.source_totals?.[k]); if(!source[k])warnings.push(`source_totals.${k} is missing or invalid`); }
    catch { source[k]=null; warnings.push(`source_totals.${k} is missing or invalid`); }
  }
  let net=zero(), vat=zero(), badLines=false;
  list(data.items).forEach((item,i)=>{
    const row:RecordData={index:i+1,source:item}; lines.push(row);
    let amount:Decimal;
    try { amount=dec(item.quantity).mul(dec(item.unit_price)).sub(optional(item.discount)??zero()); }
    catch { errors.push(`line ${i+1}: quantity and unit_price are required decimals`); row.status="undetermined"; return; }
    let n:Decimal|null=amount, v:Decimal|null=mode==="vat"&&rate?amount.mul(rate):zero();
    if(item.price_includes_vat) {
      if(!rate) { errors.push(`line ${i+1}: VAT-inclusive price needs a known rate`); n=v=null; }
      else { n=amount.div(dec(1).add(rate)); v=amount.sub(n); }
    }
    n=n?.round()??null; v=v?.round()??null;
    Object.assign(row,{calculated_net:money(n),calculated_vat:money(v),calculated_gross:n&&v?money(n.add(v)):null,status:n?"ok":"undetermined"});
    if(item.source_amount!=null && n) {
      try { const original=dec(item.source_amount), delta=original.sub(n).round();
        Object.assign(row,{source_amount:money(original),line_arithmetic_difference:money(delta)});
        if(delta.compare(zero())!==0) {row.status="arithmetic_error";badLines=true;}
      } catch { errors.push(`line ${i+1}: source_amount is invalid`); row.status="undetermined"; }
    }
    if(n)net=net.add(n); if(v)vat=vat.add(v);
  });
  const gross=net.add(vat);
  const diffs:Record<string,string|null>={net:source.net?money(source.net.sub(net)):null,vat:source.vat?money(source.vat.sub(vat)):null,gross:source.gross?money(source.gross.sub(gross)):null};
  const commercial:RecordData[]=[]; let offerNet:Decimal|null=null,offerVat:Decimal|null=null,offerGross:Decimal|null=null;
  if(data.agreed_offer) {
    try {
      offerNet=sum(list(data.agreed_offer.items).map(i=>dec(i.quantity).mul(dec(i.unit_price)).sub(optional(i.discount)??zero())));
      offerVat=mode==="vat"&&rate?offerNet.mul(rate).round():zero(); offerGross=offerNet.add(offerVat);
      const current=list(data.items), agreed=list(data.agreed_offer.items);
      current.slice(0,agreed.length).forEach((item,i)=>{
        try { const a=agreed[i], delta=dec(item.quantity).mul(dec(item.unit_price)).sub(optional(item.discount)??zero()).sub(dec(a.quantity).mul(dec(a.unit_price)));
          if(item.name===a.name && delta.compare(zero())!==0)commercial.push({type:"commercial_difference",name:item.name,difference_net:money(delta)});
        } catch { /* incomplete lines are not compared */ }
      });
    } catch { commercial.push({type:"undetermined",description:"agreed offer has incomplete line data"}); }
  }
  const commercialNet=sum(commercial.filter(x=>x.difference_net!=null).map(x=>dec(x.difference_net)));
  const commercialGross=mode==="vat"&&rate?commercialNet.mul(dec(1).add(rate)).round():null;
  const arithmeticGross=diffs.gross!==null?dec(diffs.gross):null;
  const failed=badLines||Object.values(diffs).some(v=>v!==null&&v!=="0.00");
  return {source:data,lines,calculated:{net:money(net),vat:money(vat),gross:money(gross)},
    source_totals:{net:money(source.net),vat:money(source.vat),gross:money(source.gross)},source_differences:diffs,arithmetic_differences:diffs,
    agreed_offer:{net:money(offerNet),vat:money(offerVat),gross:money(offerGross)},commercial_differences:commercial,
    commercial_difference_net:money(commercialNet),commercial_difference_gross:money(commercialGross),
    overall_difference_gross:arithmeticGross&&commercialGross?money(arithmeticGross.add(commercialGross)):null,
    errors,warnings,arithmetic_status:errors.length||mode==="unknown"?"undetermined":failed?"failed":"passed"};
}

function massKg(value: Decimal, unit: string, conversions: RecordData): Decimal | null {
  if(unit==="kg")return value;
  if(unit==="t")return value.mul(dec(1000));
  if(unit==="g")return value.div(dec(1000));
  const factor=conversions[`${unit}->kg`];
  return factor==null?null:value.mul(dec(factor));
}
export function validateMaterials(data: RecordData) {
  const errors:string[]=[],warnings:string[]=[],rows:RecordData[]=[],merged=new Map<string,{item:RecordData; quantity:Decimal; price:Decimal|null; cost:Decimal|null}>();
  const duplicate_documents:RecordData[]=[],seen=new Map<string,unknown>();
  for(const doc of list(data.documents)){
    if(doc.sha256&&seen.has(doc.sha256))duplicate_documents.push({sha256:doc.sha256,files:[seen.get(doc.sha256),doc.file]});
    else if(doc.sha256)seen.set(doc.sha256,doc.file);
  }
  list(data.items).forEach((item,i)=>{
    const row:RecordData={index:i+1,source:item};rows.push(row);
    let quantity:Decimal,price:Decimal|null;
    try {quantity=dec(item.quantity);price=optional(item.unit_price);if(typeof item.unit!=="string"||!item.unit)throw new Error();}
    catch {errors.push(`item ${i+1}: quantity and unit are required, unit_price may be missing`);row.status="undetermined";return;}
    if(quantity.compare(zero())<0)errors.push(`item ${i+1}: negative quantity`);
    Object.assign(row,{quantity:money(quantity),unit:item.unit,price:money(price)});
    try {
      if(item.unit_mass!=null) row.total_mass_kg=(item.mass_unit??"kg")==="kg"?money(quantity.mul(dec(item.unit_mass))):null;
      else if(item.total_mass!=null) row.total_mass_kg=money(massKg(dec(item.total_mass),item.mass_unit??"kg",data.unit_conversions??{}));
      else {row.total_mass_kg=null;warnings.push(`item ${i+1}: mass is not determined`);}
    }catch {errors.push(`item ${i+1}: invalid mass`);row.total_mass_kg=null;}
    row.cost=price?money(quantity.mul(price)):null;row.status=price?"ok":"undetermined";
    const key=JSON.stringify(["name_normalized","name","category","type","grade","gost","thickness","diameter","ral","unit"].map(k=>item[k]??null));
    if(item.merge!==false){
      const prev=merged.get(key);
      if(prev){prev.quantity=prev.quantity.add(quantity);if(prev.cost&&price)prev.cost=prev.cost.add(quantity.mul(price));}
      else merged.set(key,{item,quantity,price,cost:price?quantity.mul(price):null});
    }
  });
  const mergedOut=[...merged.entries()].map(([key,m])=>({key:JSON.parse(key),name:m.item.name_normalized??m.item.name,
    quantity:money(m.quantity),unit:m.item.unit,price:money(m.price),cost:money(m.cost)}));
  const totalCost=sum(mergedOut.filter(x=>x.cost!==null).map(x=>dec(x.cost)));
  const totalMass=sum(rows.filter(x=>x.total_mass_kg!=null).map(x=>dec(x.total_mass_kg)));
  return {source:data,rows,merged:mergedOut,duplicate_documents,calculated:{total_cost:money(totalCost),total_mass_kg:money(totalMass)},
    errors,warnings,status:errors.length||rows.some(r=>r.status==="undetermined")?"undetermined":"passed"};
}

function day(value: unknown): number | null {
  if(value==null||value==="")return null;
  if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))throw new Error("Invalid date");
  const time=Date.parse(value);
  if(!Number.isFinite(time)||new Date(time).toISOString().slice(0,10)!==value)throw new Error("Invalid date");
  return time;
}
function lengthM(value:Decimal, unit:string):Decimal|null{
  const factors:Record<string,string>={mm:"0.001",cm:"0.01",m:"1"};
  return factors[unit]?value.mul(dec(factors[unit])):null;
}
export function validateLogistics(data:RecordData){
  const errors:string[]=[],warnings:string[]=[],rows:RecordData[]=[];
  let volume=zero(),mass=zero(),cost=zero();
  list(data.cargo).forEach((cargo,i)=>{
    const row:RecordData={index:i+1,source:cargo};rows.push(row);
    let n:Decimal;
    try{n=dec(cargo.quantity??1);}catch{errors.push(`cargo ${i+1}: invalid quantity`);row.status="undetermined";return;}
    if(n.compare(zero())<0)errors.push(`cargo ${i+1}: negative quantity`);
    row.quantity=money(n);
    try{
      const dims=["length","width","height"].map(k=>cargo[k]==null?null:lengthM(dec(cargo[k]),cargo[`${k}_unit`]??"m"));
      if(dims.every((v):v is Decimal=>v!==null)){
        const unit=dims.reduce((a,b)=>a.mul(b),dec(1)).round(),total=unit.mul(n).round();
        row.unit_volume_m3=money(unit);row.total_volume_m3=money(total);volume=volume.add(total);
      }else{row.unit_volume_m3=row.total_volume_m3=null;warnings.push(`cargo ${i+1}: volume is undetermined`);}
    }catch{errors.push(`cargo ${i+1}: invalid dimensions`);}
    for(const field of ["net_mass","gross_mass"]){
      try{
        const value=cargo[field]==null?null:massKg(dec(cargo[field]),cargo[`${field}_unit`]??"kg",{});
        const total=value?.mul(n).round()??null;row[`${field}_kg`]=money(total);
        if(field==="gross_mass"&&total)mass=mass.add(total);
      }catch{errors.push(`cargo ${i+1}: invalid ${field}`);}
    }
    try{
      row.volumetric_mass_kg=cargo.volumetric_coefficient!=null&&row.total_volume_m3!=null?
        money(dec(row.total_volume_m3).mul(dec(cargo.volumetric_coefficient))):null;
      const gross=optional(row.gross_mass_kg),vol=optional(row.volumetric_mass_kg);
      row.chargeable_mass_kg=gross?money(vol&&vol.compare(gross)>0?vol:gross):null;
      let transport:Decimal|null=null;
      if(cargo.rate!=null&&cargo.rate_basis){
        const rate=dec(cargo.rate),charge=optional(row.chargeable_mass_kg),v=optional(row.total_volume_m3);
        switch(cargo.rate_basis){
          case "kg":transport=charge?rate.mul(charge):null;break;
          case "t":transport=charge?rate.mul(charge).div(dec(1000)):null;break;
          case "m3":transport=v?rate.mul(v):null;break;
          case "place":transport=rate.mul(n);break;
          case "fixed":transport=rate;break;
        }
        if(!transport)warnings.push(`cargo ${i+1}: tariff base cannot be calculated`);
      }
      row.transport_cost=money(transport);if(transport)cost=cost.add(transport.round());
      const plan=day(cargo.planned_arrival),actual=day(cargo.actual_arrival);
      row.delay_days=plan!==null&&actual!==null?(actual-plan)/86400000:null;
      row.overdue=plan!==null&&actual!==null&&actual>plan;
    }catch{errors.push(`cargo ${i+1}: invalid tariff or date`);}
    row.status=errors.length?"undetermined":"ok";
  });
  return {source:data,rows,calculated:{total_volume_m3:money(volume),total_gross_mass_kg:money(mass),transport_cost:money(cost)},
    errors,warnings,status:errors.length||warnings.length?"undetermined":"passed"};
}
