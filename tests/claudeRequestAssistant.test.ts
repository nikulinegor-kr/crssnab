import {test,expect} from "bun:test";
import {bearerToken,checkAssistantLimit,executeRequestTool,sanitizeProposal} from "../supabase/functions/_shared/requestAssistant";
import {confirmedProposalInput} from "../src/lib/claudeRequestAssistant";
import {callClaude,CLAUDE_MODEL,assistantProvider,callAssistantModel,OPENAI_TOOL_MODEL} from "../supabase/functions/_shared/claude";
test("JWT required",()=>{expect(()=>bearerToken(null)).toThrow();expect(()=>bearerToken("Bearer ")).toThrow();expect(bearerToken("Bearer user-token")).toBe("user-token");});
test("30 calls per hour",()=>{expect(()=>checkAssistantLimit(29)).not.toThrow();expect(()=>checkAssistantLimit(30)).toThrow("30");expect(()=>checkAssistantLimit(31)).toThrow();});
test("tools only read through supplied user client",async()=>{const calls:string[]=[];const chain:any={};for(const method of ["select","eq","order","limit"])chain[method]=(...args:any[])=>{calls.push(method);return chain;};chain.then=(resolve:any)=>resolve({data:[{id:"visible"}],error:null});const db={rpc:async()=>({data:true,error:null}),from:(table:string)=>{calls.push(table);return chain;}};expect(await executeRequestTool(db,"get_linked_tasks",{id:"request"},{id:"request",organization_id:"org"},"user")).toEqual([{id:"visible"}]);expect(calls).toContain("planner_tasks");expect(calls).not.toContain("insert");});
test("tools reject another request",async()=>{await expect(executeRequestTool({from:()=>{throw Error("must not read");}},"get_request",{id:"other"},{id:"request"})).rejects.toThrow();});
test("proposals do not write and strip outsiders",()=>{const proposal=sanitizeProposal({title:"Уточнить отгрузку",description:"Позвонить",priority:"high",assignee_id:"outsider"},["member"]);expect(proposal?.assignee_id).toBeNull();expect(proposal?.type).toBe("create_task");});
test("task creation requires explicit UI confirmation and request id",()=>{const p=sanitizeProposal({title:"Проверить",description:"",priority:"medium"},[]);if(!p)throw Error("expected proposal");expect(confirmedProposalInput(p,"request",false)).toBeNull();expect(confirmedProposalInput(p,"request",true)?.request_id).toBe("request");});
test("shared Claude uses requested model",async()=>{let model="";await callClaude("test-credential",{messages:[]},async(_url,options)=>{model=JSON.parse(String(options?.body)).model;return new Response(JSON.stringify({content:[],usage:{}}));});expect(model).toBe("claude-sonnet-5-5");expect(CLAUDE_MODEL).toBe(model);});
test("assistant prefers the OpenAI key and falls back to Anthropic",()=>{
  expect(assistantProvider(n=>({OPENAI_API_KEY:"o",ANTHROPIC_API_KEY:"a"} as any)[n])).toEqual({provider:"openai",key:"o"});
  expect(assistantProvider(n=>({ANTHROPIC_API_KEY:"a"} as any)[n])).toEqual({provider:"anthropic",key:"a"});
  expect(assistantProvider(()=>undefined)).toBeNull();
});
test("OpenAI assistant call sends tools and attached PDF and returns tool calls in the shared shape",async()=>{
  let url="",sent:any;
  const result=await callAssistantModel({provider:"openai",key:"test-credential"},{system:"s",tools:[{name:"get_request",description:"d",input_schema:{type:"object"}}],
    messages:[{role:"user",content:[{type:"document",source:{type:"base64",media_type:"application/pdf",data:"QQ=="}},{type:"text",text:"счёт"}]}]},
    async(u,options)=>{url=String(u);sent=JSON.parse(String(options?.body));return new Response(JSON.stringify({choices:[{finish_reason:"tool_calls",message:{content:null,tool_calls:[{id:"c1",function:{name:"get_request",arguments:"{\"id\":\"r\"}"}}]}}],usage:{prompt_tokens:5,completion_tokens:2}}));});
  expect(url).toBe("https://api.openai.com/v1/chat/completions");
  expect(sent.model).toBe(OPENAI_TOOL_MODEL);expect(sent.reasoning_effort).toBe("none");expect(sent.tools[0].function.name).toBe("get_request");
  expect(sent.messages[1].content[0]).toEqual({type:"file",file:{filename:"document.pdf",file_data:"data:application/pdf;base64,QQ=="}});
  expect(result.content).toEqual([{type:"tool_use",id:"c1",name:"get_request",input:{id:"r"}}]);
  expect(result.usage).toEqual({input_tokens:5,output_tokens:2});
});
test("OpenAI balance error is reported without retries",async()=>{
  let calls=0;
  await expect(callAssistantModel({provider:"openai",key:"k"},{messages:[{role:"user",content:"x"}]},async()=>{calls++;return new Response(JSON.stringify({error:{code:"insufficient_quota"}}),{status:429});})).rejects.toThrow("OpenAI закончились средства");
  expect(calls).toBe(1);
});

test("request logistics uses exact tariffs and leaves missing totals unknown", async () => {
  const request = { id:"request", organization_id:crypto.randomUUID() };
  const db = {
    rpc:async (_name:string, args:any) => ({error:null,data:args._permission_key !== "deny"}),
    from:() => { throw new Error("The calculation must not read or write records"); },
  };
  const input = {id:request.id,data:{cargo:[{quantity:"3",rate_basis:"place",rate:"10.22"}]}};
  const result = await executeRequestTool(db,"validate_logistics",input,request,"member");
  expect(result.calculated).toEqual({total_volume_m3:null,total_gross_mass_kg:null,transport_cost:"30.66"});
  input.data.cargo.push({quantity:"1",rate_basis:"kg",rate:"10"});
  expect((await executeRequestTool(db,"validate_logistics",input,request,"member")).calculated.transport_cost).toBeNull();
  await expect(executeRequestTool(db,"validate_logistics",{...input,id:"other"},request,"member")).rejects.toThrow();
  const denied = {...db,rpc:async () => ({error:null,data:false})};
  await expect(executeRequestTool(denied,"validate_logistics",input,request,"member")).rejects.toThrow();
});
