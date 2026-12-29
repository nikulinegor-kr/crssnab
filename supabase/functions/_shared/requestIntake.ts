export function suggestedPriority(text:string):{value:string;reason:string}|null {
  const clauses=text.toLowerCase().split(/[.!?;\n]/).filter(Boolean);
  const emergency=clauses.find(c=>!/(?:нет|без|не|отсутств|предотврат|риск|возможн|профилакти)/u.test(c) &&
    /(?:произошла авария|авария произошла|подтвержд[её]нн[\p{L}]* прост|техника простаивает|техника стоит|оборудование остановлено|из-за аварии)/u.test(c));
  if(emergency)return {value:"Аварийно",reason:emergency.trim().slice(0,200)};
  const urgent=clauses.find(c=>!/(?:^|[^\p{L}])(?:нет|без|не)(?:$|[^\p{L}])|отсутств|риск/u.test(c) &&
    /(?:срочно|срочная потребность|срочная закупка|неотложно|нужно к завтрашнему дню)/u.test(c));
  if(urgent)return {value:"Приоритетно",reason:urgent.trim().slice(0,200)};
  return null;
}

const numberWords:Record<string,number>={"один":1,"одну":1,"одна":1,"два":2,"две":2,"двух":2,"три":3,"трёх":3,"четыре":4,"пять":5,"шесть":6,"семь":7,"восемь":8,"девять":9,"десять":10};
export function explicitPriority(text:string):string|undefined {
  const t=text.toLowerCase().replace(/ё/g,"е");
  return /приоритет[\p{L}]*\s*(?:на\s+)?планов[\p{L}]*/u.test(t)?"Планово":
    /приоритет[\p{L}]*\s*(?:на\s+)?аварийн[\p{L}]*/u.test(t)?"Аварийно":
    /приоритет[\p{L}]*\s*(?:на\s+)?приоритетн[\p{L}]*/u.test(t)?"Приоритетно":undefined;
}
export function voiceEditTargets(text:string):{fields:string[];quantity?:number;priority?:string} {
  const t=text.toLowerCase().replace(/ё/g,"е");
  if(!/(?:поменяй|измени|исправь|поставь|назначь|замени|обнови|укажи)/u.test(t))return {fields:[]};
  const fields:string[]=[];
  const patterns:Record<string,RegExp>={quantity:/количеств/u,priority:/приоритет/u,executor:/исполнител/u,
    applicant:/заявител/u,object_id:/объект/u,equipment_id:/техник/u,comments:/комментари/u,
    applicant_justification:/обоснован/u,planned_delivery_date:/срок|поставк/u,contractor:/поставщик/u,description:/названи|описани/u,unit:/единиц/u};
  for(const [field,re] of Object.entries(patterns))if(re.test(t))fields.push(field);
  const q=t.match(/(?:количеств[\p{L}]*\s*(?:на|до|[:=])?\s*)(\d+|\p{L}+)/u)?.[1];
  const quantity=q?(/^\d+$/.test(q)?Number(q):numberWords[q]):undefined;
  const priority=explicitPriority(t);
  return {fields,quantity,priority};
}

export function referenceMatches(text:string,values:Array<{id:string;name:string;contract_number?:string|null}>):string[] {
  const stop=new Set(["на","по","для","из","до","от","об","за","не","все","или","объект","контракт","заявитель","исполнитель","поставщик","техника"]);
  const words=text.toLowerCase().replace(/ё/g,"е").match(/[\p{L}\p{N}]{2,}/gu)??[];
  const scores=values.map(v=>{
    const tokens=(v.name+" "+(v.contract_number??"")).toLowerCase().replace(/ё/g,"е").match(/[\p{L}\p{N}]{2,}/gu)??[];
    const score=tokens.filter(w=>!stop.has(w)).reduce((n,w)=>n+(words.some(q=>q===w||(q.length>=4&&w.startsWith(q.slice(0,Math.max(4,q.length-2)))))?1:0),0);
    return {id:v.id,score};
  }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score);
  return scores.length?scores.filter(x=>x.score===scores[0].score).map(x=>x.id):[];
}
