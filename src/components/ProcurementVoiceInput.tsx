import { useEffect, useRef, useState } from "react";
import { Mic, Square, Loader2, AudioLines } from "lucide-react";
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
export function ProcurementVoiceInput({organizationId,onText,compact=false,disabled=false,domain="procurement"}:{organizationId:string;onText:(text:string)=>void;compact?:boolean;disabled?:boolean;domain?:"procurement"|"logistics"}) {
 const [file,setFile]=useState<File|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [recording,setRecording]=useState(false),[starting,setStarting]=useState(false);
 const recorder=useRef<MediaRecorder|null>(null), stream=useRef<MediaStream|null>(null);
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;if(timer.current)clearTimeout(timer.current);
   if(recorder.current?.state==="recording"){recorder.current.onstop=null;recorder.current.stop();}
   stream.current?.getTracks().forEach(t=>t.stop());};},[]);
 const transcribe=async(source:File)=>{
   if(busy)return;
   setBusy(true);setError("");
   try{
     const wav=await toWav(source);
     const {data,error}=await supabase.functions.invoke("transcribe-procurement",{
       body:wav as any,headers:{"Content-Type":"audio/wav","x-organization-id":organizationId,"x-ai-domain":domain}
     });
     if(error||typeof data?.text!=="string")throw new Error("Транскрипция недоступна. Проверьте настройки и бюджет AI.");
     if(mounted.current){onText(data.text);setFile(null);}
   }catch(e){if(mounted.current)setError(e instanceof Error?e.message:"Не удалось распознать запись.");}
   finally{if(mounted.current)setBusy(false);}
 };
 const start=async()=>{
   if(starting||busy||recording)return;
   setError("");setStarting(true);
   try{
     if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==="undefined")throw new Error("Запись недоступна в этом браузере. Загрузите аудиофайл.");
     const media=await navigator.mediaDevices.getUserMedia({audio:true});
     if(!mounted.current){media.getTracks().forEach(t=>t.stop());return;}
     stream.current=media;
     const r=new MediaRecorder(media);recorder.current=r;const chunks:Blob[]=[];
     r.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
     r.onerror=()=>{media.getTracks().forEach(t=>t.stop());setError("Ошибка записи. Проверьте микрофон.");setRecording(false);};
     r.onstop=()=>{
       if(timer.current)clearTimeout(timer.current);
       media.getTracks().forEach(t=>t.stop());recorder.current=null;
       if(!mounted.current)return;
       setRecording(false);
       const blob=new Blob(chunks,{type:r.mimeType||"audio/webm"});
       if(blob.size)void transcribe(new File([blob],"recording",{type:blob.type}));
       else setError("Запись пуста. Повторите попытку.");
     };
     r.start();setRecording(true);
     timer.current=setTimeout(()=>{if(r.state==="recording")r.stop();},59000);
   }catch(e){stream.current?.getTracks().forEach(t=>t.stop());setError(e instanceof Error?e.message:"Нет доступа к микрофону.");}
   finally{if(mounted.current)setStarting(false);}
 };
 if(compact)return <div className="request-voice-compact">
   <Button type="button" size="icon" variant={recording?"destructive":"default"}
     className="request-mic-button" disabled={disabled||busy||starting}
     aria-label={recording?"Остановить запись и распознать":"Записать голосовое сообщение"}
     title={recording?"Остановить запись":"Записать голосовое сообщение"}
     onClick={()=>recording?recorder.current?.stop():void start()}>
     {busy||starting?<Loader2 className="h-5 w-5 animate-spin"/>:recording?<Square className="h-5 w-5"/>:<Mic className="h-5 w-5"/>}
   </Button>
   <label className="request-audio-upload" title="Загрузить аудиофайл">
     <AudioLines className="h-4 w-4"/> <span>Аудиофайл</span>
     <input type="file" accept="audio/*" className="sr-only" disabled={disabled||busy||recording||starting}
       onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void transcribe(f);}} />
   </label>
   {(recording||busy)&&<span role="status" className="text-xs text-muted-foreground">{recording?"Идёт запись. Нажмите для остановки.":"Распознавание…"}</span>}
   {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
 </div>;
 return <div className="space-y-2">
   <div className="flex flex-wrap items-center gap-2">
     {recording?<Button type="button" variant="destructive" onClick={()=>recorder.current?.stop()}><Square className="mr-2 h-4 w-4"/>Остановить и распознать</Button>:
       <Button type="button" variant="outline" disabled={busy||starting} onClick={()=>void start()}><Mic className="mr-2 h-4 w-4"/>{busy?"Распознавание…":starting?"Подключение…":"Диктовать"}</Button>}
     <span className="text-xs text-muted-foreground">{recording?"Идёт запись · до 60 секунд":"Запись будет передана в OpenAI для распознавания"}</span>
   </div>
   <Input type="file" accept="audio/*" aria-label="Загрузить голосовое сообщение" disabled={busy||recording||starting}
     onChange={e=>setFile(e.target.files?.[0]??null)}/>
   {file&&<Button type="button" variant="outline" disabled={busy||recording} onClick={()=>void transcribe(file)}>
     {busy?"Распознавание…":"Передать запись в OpenAI и распознать"}</Button>}
   {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
 </div>;
}
