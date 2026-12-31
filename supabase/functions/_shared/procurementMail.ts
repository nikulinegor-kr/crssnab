export type MailKind = "quote"|"invoice";
export type MailLine = {name:string;article?:string|null;unit?:string|null;quantity?:number|null};
export const DEFAULT_SIGNATURE="С уважением,\nНикулин Егор Викторович\nТел.: +7 (923) 101-99-44";
export function mailDraft(kind:MailKind,lines:MailLine[],signature:string){
 const clean=(v:unknown)=>String(v??"").replace(/[\r\n|]+/g," ").trim();
 const table=["№ | Наименование | Артикул | Ед. изм. | Количество",
  ...lines.map((l,i)=>[i+1,clean(l.name),clean(l.article)||"—",clean(l.unit)||"—",l.quantity??"—"].join(" | "))].join("\n");
 const subject=kind==="quote"?"Запрос коммерческого предложения":"Запрос счёта";
 const ask=kind==="quote"?"Просим предоставить коммерческое предложение с указанием стоимости, наличия, сроков поставки и условий оплаты.":"Просим выставить счёт и сообщить о наличии товара и сроках отгрузки.";
 return {subject,body:`Добрый день!\n\n${ask}\n\n${table}\n\n${signature.trim()}`};
}
export function validEmail(s:string){return s.length<=254&&/^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?)+$/.test(s);}
export function base64(bytes:Uint8Array):string{
 let s="";for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);
}
const utf8=(s:string)=>base64(new TextEncoder().encode(s));
const wrap=(s:string)=>s.match(/.{1,76}/g)?.join("\r\n")??"";
const escapeHtml=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
function mailHtml(body:string){
 const lines=body.split("\n"), out:string[]=[];
 for(let i=0;i<lines.length;i++){
  if(lines[i].trim()==="№ | Наименование | Артикул | Ед. изм. | Количество"){
   const row=(line:string,tag:"th"|"td")=>"<tr>"+line.split(" | ").map(v=>`<${tag} style="border:1px solid #bbb;padding:6px;text-align:left">${escapeHtml(v)}</${tag}>`).join("")+"</tr>";
   out.push('<table style="border-collapse:collapse">',row(lines[i],"th"));
   while(i+1<lines.length&&lines[i+1].split(" | ").length===5)out.push(row(lines[++i],"td"));
   out.push("</table>");
  }else out.push(lines[i]?'<div>'+escapeHtml(lines[i])+'</div>':"<br>");
 }
 return '<html><body style="font-family:Arial,sans-serif;font-size:14px">'+out.join("")+"</body></html>";
}
export function gmailMime(subject:string,to:string,body:string,pdf:Uint8Array,boundary:string,from:string){
 if(!validEmail(from)||!validEmail(to)||/[\r\n]/.test(subject)||subject.length>200||!/^crss_[a-zA-Z0-9-]+$/.test(boundary))throw new Error("Некорректное письмо.");
 const alt=boundary+"_alternative", chars=Array.from(subject), words:string[]=[];
 let chunk="";
 for(const ch of chars){
  if(new TextEncoder().encode(chunk+ch).length>42){words.push("=?UTF-8?B?"+utf8(chunk)+"?=");chunk="";}
  chunk+=ch;
 }
 if(chunk)words.push("=?UTF-8?B?"+utf8(chunk)+"?=");
 const lines=[
  `From: ${from}`,`To: ${to}`,`Subject: ${words.join("\r\n ")}`,"MIME-Version: 1.0",`Content-Type: multipart/mixed; boundary="${boundary}"`,"",
  `--${boundary}`,`Content-Type: multipart/alternative; boundary="${alt}"`,"",
  `--${alt}`,'Content-Type: text/plain; charset="UTF-8"',"Content-Transfer-Encoding: base64","",wrap(utf8(body)),
  `--${alt}`,'Content-Type: text/html; charset="UTF-8"',"Content-Transfer-Encoding: base64","",wrap(utf8(mailHtml(body))),`--${alt}--`,
  `--${boundary}`,'Content-Type: application/pdf; name="company-card.pdf"','Content-Disposition: attachment; filename="company-card.pdf"',"Content-Transfer-Encoding: base64","",wrap(base64(pdf)),`--${boundary}--`,""
 ];
 return base64(new TextEncoder().encode(lines.join("\r\n"))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
}
export function latestPurchaseDate(neededBy:string,leadDays:number):string|null{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(neededBy)||!Number.isInteger(leadDays)||leadDays<0||leadDays>3650)return null;
 const d=new Date(neededBy+"T00:00:00Z");
 if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==neededBy)return null;
 d.setUTCDate(d.getUTCDate()-leadDays);return d.toISOString().slice(0,10);
}

/** Only the recipient's actual incoming messages count; Gmail snippets are plain text. */
export function supplierReplies(messages: any[], recipient: string, originalId: string, sentAt: string|null) {
 const sentMs=sentAt?Date.parse(sentAt):NaN;
 return messages.filter(m=>{
  if(!m || m.id===originalId || m.labelIds?.includes("SENT") || m.labelIds?.includes("DRAFT"))return false;
  const from=(m.payload?.headers??[]).find((h:any)=>String(h.name).toLowerCase()==="from")?.value??"";
  const address=(String(from).match(/<([^<>]+)>/)?.[1]||String(from)).trim().toLowerCase();
  const ms=Number(m.internalDate);
  return address===recipient.trim().toLowerCase() && Number.isFinite(ms) && ms>0 && (!Number.isFinite(sentMs)||ms>=sentMs);
 });
}
export function supplierReplyStatus(count:number|null, sentAt:string|null, now=Date.now(), waitHours=48) {
 if(count===null)return "unchecked";
 if(count>0)return "replied";
 const sent=sentAt?Date.parse(sentAt):NaN;
 return Number.isFinite(sent)&&now-sent>=waitHours*3600000?"overdue":"waiting";
}

export type MailObservation = {reply_count:number|null;reply_checked_at:string|null;reply_check_error:boolean};
export function freshReplyCount(row:MailObservation,now=Date.now()):number|null {
 const checked=row.reply_checked_at?Date.parse(row.reply_checked_at):NaN;
 if(row.reply_check_error||!Number.isFinite(checked)||checked>now+60000||now-checked>2*3600000||
    row.reply_count===null||!Number.isInteger(row.reply_count)||row.reply_count<0)return null;
 return row.reply_count;
}
export type MailFollowupRow=MailObservation&{id:string;request_ids:string[];supplier_id:string;kind:MailKind;state:string;sent_at:string|null;created_at:string};
/** Only the newest attempt for the same request/supplier/purpose can trigger a follow-up. */
export function overdueSupplierRequests(rows:MailFollowupRow[],requestId:string,now=Date.now()):number {
 const latest=new Map<string,MailFollowupRow>();
 for(const row of rows.filter(r=>r.request_ids.includes(requestId))){
  const key=row.supplier_id+":"+row.kind,old=latest.get(key);
  if(!old||row.created_at>old.created_at||(row.created_at===old.created_at&&row.id>old.id))latest.set(key,row);
 }
 return [...latest.values()].filter(r=>r.state==="sent"&&supplierReplyStatus(freshReplyCount(r,now),r.sent_at,now)==="overdue").length;
}
