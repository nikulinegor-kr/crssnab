import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";

async function toWav(file:File):Promise<ArrayBuffer> {
  if(file.size>15*1024*1024) throw new Error("Запись должна быть меньше 15 МБ.");
  const context=new AudioContext();
  let audio:AudioBuffer;
  try { audio=await context.decodeAudioData(await file.arrayBuffer()); } finally { await context.close(); }
  if(audio.duration<=0||audio.duration>60) throw new Error("Запись должна длиться не более 60 секунд.");
  const offline=new OfflineAudioContext(1,Math.ceil(audio.duration*16000),16000);
  const source=offline.createBufferSource();source.buffer=audio;source.connect(offline.destination);source.start();
  const samples=(await offline.startRendering()).getChannelData(0);
  const buffer=new ArrayBuffer(44+samples.length*2), view=new DataView(buffer);
  const tag=(offset:number,text:string)=>{for(let i=0;i<text.length;i++)view.setUint8(offset+i,text.charCodeAt(i));};
  tag(0,"RIFF");view.setUint32(4,buffer.byteLength-8,true);tag(8,"WAVE");tag(12,"fmt ");
  view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);
  view.setUint32(24,16000,true);view.setUint32(28,32000,true);view.setUint16(32,2,true);view.setUint16(34,16,true);
  tag(36,"data");view.setUint32(40,samples.length*2,true);
  samples.forEach((s,i)=>view.setInt16(44+i*2,Math.round(Math.max(-1,Math.min(1,s))*32767),true));
  return buffer;
}
export function ProcurementVoiceInput({organizationId,onText}:{organizationId:string;onText:(text:string)=>void}) {
 const [file,setFile]=useState<File|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const transcribe=async()=>{
   if(!file||busy)return;
   setBusy(true);setError("");
   try{
     const wav=await toWav(file);
     const {data,error}=await supabase.functions.invoke("transcribe-procurement",{
       body:wav as any,headers:{"Content-Type":"audio/wav","x-organization-id":organizationId}
     });
     if(error||typeof data?.text!=="string")throw new Error("Транскрипция недоступна. Проверьте настройки и бюджет AI.");
     onText(data.text);setFile(null);
   }catch(e){setError(e instanceof Error?e.message:"Не удалось распознать запись.");}finally{setBusy(false);}
 };
 return <div className="space-y-2">
   <Input type="file" accept="audio/*" aria-label="Голосовое сообщение" disabled={busy}
     onChange={e=>setFile(e.target.files?.[0]??null)}/>
   {file&&<Button type="button" variant="outline" disabled={busy} onClick={()=>void transcribe()}>
     {busy?"Распознавание…":"Передать запись в OpenAI и распознать"}</Button>}
   {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
 </div>;
}
