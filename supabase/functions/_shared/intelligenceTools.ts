import { intelligenceDeliveryOverdue } from "./intelligenceMetrics.ts";
import { ITEM_FIELDS, SHIPMENT_FIELDS, safeOffers, safeShipments } from "./intelligenceProjection.ts";
import { compareOffers, compareRequestOffers } from "./intelligenceComparison.ts";
import { validateInvoice, validateMaterials, validateLogistics } from "./intelligenceValidators.ts";
import { requireAiOrganization } from "./aiOrganizationAccess.ts";
import { isUuid, MaterialAccessError } from "./materialStatementAccess.ts";

export type RequestDraft = { description: string; quantity: number; unit: string; priority?: string; object_id?: string; comments?: string; duplicates?: Array<{ id: string; description: string; status: string }> };
const schema = (properties: Record<string, unknown>, required: string[]) => ({ type: "object", properties, required, additionalProperties: false });
const text = { type: "string" };
export const intelligenceTools = [
  { name: "search_requests", description: "Поиск доступных заявок организации по описанию", input_schema: schema({ query: text }, ["query"]) },
  { name: "request_details", description: "Данные, история, поставки или задачи доступной заявки", input_schema: schema({ id: text, section: { type: "string", enum: ["details","history","shipments","tasks","offers","items"] } }, ["id","section"]) },
  { name: "search_suppliers", description: "Поиск поставщиков организации", input_schema: schema({ query: text }, ["query"]) },
  { name: "search_materials", description: "Поиск позиций ведомостей материалов", input_schema: schema({ query: text }, ["query"]) },
  { name: "search_warehouse", description: "Найти складскую номенклатуру и остатки", input_schema: schema({ query: text }, ["query"]) },
  { name: "search_tasks", description: "Найти доступные задачи планировщика", input_schema: schema({ query: text }, ["query"]) },
  { name: "search_documents", description: "Найти документы объектов по названию без открытия внешних ссылок", input_schema: schema({ query: text }, ["query"]) },
  { name: "compare_request_offers", description: "Сравнить сохранённые КП доступной заявки по UUID, без выдуманных цен", input_schema: schema({ id:text },["id"]) },
  { name: "compare_offers", description: "Сравнить предоставленные КП. Курс и дополнительные расходы указываются явно, расходы в валюте сравнения", input_schema: schema({
    target_currency: text, offers: { type: "array", items: { type: "object", properties: {
      supplier: text, currency: text, amount: text, rate: text, extra_cost: text, days: { type: "number" }, incoterm: text
    }, required: ["supplier","currency","amount"], additionalProperties: false } }
  }, ["target_currency","offers"]) },
  { name: "search_knowledge", description: "Поиск по корпоративным инструкциям", input_schema: schema({ query: text }, ["query"]) },
  { name: "executive_summary", description: "Сводка руководителя по объектам, сотрудникам, заявкам и финансам. Даты YYYY-MM-DD; пустая строка означает весь период. Используй для управленческих вопросов.", input_schema: schema({
    from:text,to:text,object:text,executor:text
  }, ["from","to","object","executor"]) },
  { name: "validate_invoice", description: "Проверить арифметику счёта по предоставленным исходным данным", input_schema: schema({ data: { type: "object", additionalProperties: true } }, ["data"]) },
  { name: "validate_materials", description: "Проверить количество, массу и стоимость материалов по исходным данным", input_schema: schema({ data: { type: "object", additionalProperties: true } }, ["data"]) },
  { name: "validate_logistics", description: "Рассчитать перевозку по указанным тарифам и параметрам груза", input_schema: schema({ data: { type: "object", additionalProperties: true } }, ["data"]) },
  { name: "prepare_request", description: "Подготовить черновик заявки для проверки в форме. Не сохраняет заявку.", input_schema: schema({
    description: text, quantity: { type: "number" }, unit: text, priority: text, object_id: text, comments: text,
  }, ["description","quantity","unit"]) },
];
const clean = (v: unknown) => String(v ?? "").replace(/[^\p{L}\p{N}\s.-]/gu, " ").trim().slice(0, 100);
const REQUEST_DETAILS = "id,description,status,priority,object_id,quantity,unit,amount,amount_2,amount_3,invoice_number,invoice_number_2,invoice_number_3,invoice_date,payment_status,payment_percent,payment_percentage,payment_date,delivery_date,shipment_date,transport_company,waybill_number,equipment_id,applicant,executor,comments,commercial_offers,request_date,updated_at,planned_delivery_date,actual_arrival_date";

export async function selectedRequestDetails(db: any, user: string, org: string, ids: string[]) {
  if (!ids.length || ids.length > 20 || !ids.every(isUuid))
    throw new MaterialAccessError(400, "Выберите от одной до 20 заявок.");
  await requireAiOrganization(db, user, org, "crm.requests");
  const ordered = [...new Set(ids.map(id => id.toLowerCase()))];
  const {data, error} = await db.from("requests").select(REQUEST_DETAILS)
    .eq("organization_id", org).in("id", ordered);
  if (error || !Array.isArray(data)) throw new MaterialAccessError(503, "Не удалось загрузить заявки.");
  const rows = new Map<string, any>(data.map(row => [row.id, row]));
  return ordered.map(id => {
    const row = rows.get(id);
    if (!row) throw new MaterialAccessError(403, "Часть выбранных заявок недоступна. Обновите список.");
    return {...row, commercial_offers: safeOffers(row.commercial_offers)};
  });
}

export async function executeIntelligenceTool(db: any, user: string, org: string, name: string, input: any,
  drafts: RequestDraft[]) {
  const permit = (key: string) => requireAiOrganization(db, user, org, key);
  const read = async (q: any) => {
    const { data, error } = await q;
    if (error) throw new Error("Данные недоступны.");
    return data;
  };
  switch (name) {
    case "search_requests": {
      await permit("crm.requests");
      const q = clean(input?.query);
      if (!q) throw new Error("Укажите запрос поиска.");
      return read(db.from("requests").select("id,description,status,priority,object_id,quantity,unit,delivery_date,created_at")
        .eq("organization_id", org).ilike("description", `%${q}%`).order("created_at",{ascending:false}).limit(20));
    }
    case "request_details": {
      await permit("crm.requests");
      if (!isUuid(input?.id)) throw new Error("Некорректная заявка.");
      const request = await read(db.from("requests").select(REQUEST_DETAILS)
        .eq("organization_id",org).eq("id",input.id).maybeSingle());
      if (!request) throw new Error("Заявка недоступна.");
      if (input.section === "details") return { ...request, commercial_offers: safeOffers(request.commercial_offers) };
      if (input.section === "history") return {
        activities: await read(db.from("request_activities").select("action,description,created_at").eq("organization_id",org).eq("request_id",request.id).order("created_at",{ascending:false}).limit(30)),
        comments: await read(db.from("request_comments").select("content,created_at,user_id").eq("request_id",request.id).order("created_at",{ascending:false}).limit(30)),
      };
      if (input.section === "offers") return { commercial_offers: safeOffers(request.commercial_offers) };
      if (input.section === "items") return read(db.from("request_items").select(ITEM_FIELDS).eq("organization_id",org).eq("request_id",request.id).limit(100));
      if (input.section === "shipments") { await permit("erp.shipments"); return safeShipments(await read(db.from("request_shipments").select(SHIPMENT_FIELDS).eq("organization_id",org).eq("request_id",request.id).limit(30)),org); }
      if (input.section === "tasks") { const access = await db.rpc("user_has_planner_access",{_user_id:user,_org_id:org}); if (access.error || access.data !== true) throw new Error("Нет доступа к задачам."); return read(db.from("planner_tasks").select("id,title,status,priority,due_date,assignee_id").eq("organization_id",org).eq("request_id",request.id).limit(50)); }
      throw new Error("Раздел недоступен.");
    }
    case "search_suppliers": {
      await permit("erp.suppliers");
      const q = clean(input?.query); if (!q) throw new Error("Укажите запрос поиска.");
      return read(db.from("suppliers").select("id,name,category,nomenclature").eq("organization_id",org).ilike("name",`%${q}%`).limit(10));
    }
    case "search_materials": {
      await permit("project.material_statements");
      const q = clean(input?.query); if (!q) throw new Error("Укажите запрос поиска.");
      return read(db.from("material_statement_items").select("id,name,unit,quantity,standard,type_mark,notes,statement_id")
        .eq("organization_id",org).ilike("name",`%${q}%`).limit(30));
    }
    case "search_warehouse": {
      await permit("erp.warehouse");
      const q = clean(input?.query); if (!q) throw new Error("Укажите запрос поиска.");
      const products = await read(db.from("warehouse_products").select("id,name,article,unit,updated_at")
        .eq("organization_id",org).ilike("name",`%${q}%`).limit(20));
      if (!products?.length) return [];
      const units = await read(db.from("warehouse_units").select("id,product_id")
        .eq("organization_id",org).in("product_id",products.map((p:any)=>p.id)).limit(1000));
      const balances = units?.length ? await read(db.from("warehouse_balances").select("unit_id,quantity,warehouse_id")
        .eq("organization_id",org).in("unit_id",units.map((u:any)=>u.id)).limit(1000)) : [];
      const productByUnit = new Map((units ?? []).map((u:any)=>[u.id,u.product_id]));
      return products.map((p:any)=>({...p, balances:(balances ?? []).filter((b:any)=>productByUnit.get(b.unit_id)===p.id)
        .map((b:any)=>({warehouse_id:b.warehouse_id,quantity:b.quantity})),
        may_be_truncated:(units?.length ?? 0)>=1000 || (balances?.length ?? 0)>=1000}));
    }
    case "search_tasks": {
      const access=await db.rpc("user_has_planner_access",{_user_id:user,_org_id:org});
      if(access.error || access.data!==true) throw new Error("Нет доступа к задачам.");
      const q=clean(input?.query); if(!q) throw new Error("Укажите запрос поиска.");
      // Private tasks remain visible only to their creator or assignee.
      return read(db.from("planner_tasks").select("id,title,status,priority,due_date,updated_at")
        .eq("organization_id",org).or(`is_private.eq.false,created_by.eq.${user},assignee_id.eq.${user}`)
        .ilike("title",`%${q}%`).limit(20));
    }
    case "search_documents": {
      await permit("project.documents");
      const q = clean(input?.query); if (!q) throw new Error("Укажите запрос поиска.");
      return read(db.from("object_documents").select("id,name,doc_type,object_id,created_at").eq("organization_id",org).ilike("name",`%${q}%`).limit(20));
    }
    case "compare_request_offers": {
      await permit("crm.requests");
      if (!isUuid(input?.id)) throw new Error("Некорректная заявка.");
      const request=await read(db.from("requests").select("id,description,commercial_offers")
        .eq("organization_id",org).eq("id",input.id).maybeSingle());
      if (!request) throw new Error("Заявка недоступна.");
      return { request_id:request.id, description:request.description, ...compareRequestOffers(request.commercial_offers) };
    }
    case "compare_offers": {
      await permit("crm.requests");
      return compareOffers(input?.offers,input?.target_currency);
    }
    case "search_knowledge": {
      const q = clean(input?.query); if (!q) throw new Error("Укажите запрос поиска.");
      return read(db.from("ai_intelligence_knowledge").select("id,title,content,created_at").eq("organization_id",org)
        .ilike("title",`%${q}%`).limit(10));
    }
    case "executive_summary": {
      await permit("analytics.executive");
      const date = (v:unknown) => typeof v==="string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "";
      const from=date(input?.from), to=date(input?.to);
      const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Yakutsk"}).format(new Date());
      const objects=await read(db.from("request_objects").select("id,name,contract_number").eq("organization_id",org).limit(1000));
      const objectQuery=clean(input?.object).toLowerCase(), executorQuery=clean(input?.executor).toLowerCase();
      const objectIds=new Set((objects??[]).filter((o:any)=>!objectQuery || (o.name+" "+(o.contract_number??"")).toLowerCase().includes(objectQuery)).map((o:any)=>o.id));
      const groups:Record<string,any>={}, people:Record<string,any>={}, sources:any[]=[];
      let count=0, overdue=0, knownPaid=0, knownOutstanding=0, unknownPayment=0, truncated=false;
      const closed=new Set(["Выполнено","Доставлено","Закрыто","Отменено","Отмена","Отклонено"]);
      // Bounded reads are explicitly marked incomplete when the limit is reached.
      for(let offset=0;offset<10000;offset+=1000){
        let q=db.from("requests").select("id,description,object_id,executor,status,priority,request_date,updated_at,amount,amount_2,amount_3,payment_percent,planned_delivery_date,delivery_date,actual_arrival_date,archived,is_project")
          .eq("organization_id",org).eq("is_project",false).order("id").range(offset,offset+999);
        if(from)q=q.gte("request_date",from);if(to)q=q.lte("request_date",to);
        const rows=await read(q);
        for(const r of rows??[]){
          if(objectQuery&&!objectIds.has(r.object_id) || executorQuery && !(r.executor??"").toLowerCase().includes(executorQuery))continue;
          if(["Отменено","Отмена","Отклонено"].includes(r.status))continue;
          const o=(objects??[]).find((x:any)=>x.id===r.object_id), key=o?.name??"Без объекта", who=r.executor||"Не назначен";
          const g=groups[key]??={requests:0,active:0,emergency:0,overdue:0,invoiceTotal:0};
          const p=people[who]??={requests:0,active:0,overdue:0};
          const active=!r.archived&&!closed.has(r.status), due=r.planned_delivery_date||r.delivery_date;
          // Legacy dates are not sufficient to prove an overdue shipment. Use the corrected logistics RPC below.
          const total=[r.amount,r.amount_2,r.amount_3].reduce((s,n)=>s+Math.round(Number(n||0)*100),0)/100;
          g.requests++;p.requests++;count++;g.invoiceTotal+=total;
          if(active){g.active++;p.active++;}
          if(active && /авар/i.test(r.priority??""))g.emergency++;
          if(r.payment_percent!=null && r.payment_percent>=0 && r.payment_percent<=100){knownPaid+=Math.round(total*r.payment_percent)/100;knownOutstanding+=Math.round(total*(100-r.payment_percent))/100;}else if(total>0)unknownPayment++;
          if(sources.length<20 && active) sources.push({id:r.id,description:r.description,updated_at:r.updated_at});
        }
        if((rows?.length??0)<1000)break;
        if(offset===9000)truncated=true;
      }
      const late=await read(db.rpc("logistics_delay_details",{p_org:org,p_day:today}));
      for(const r of late??[]){
        if(objectQuery&&!objectIds.has(r.object_id)||executorQuery&&!(r.executor??"").toLowerCase().includes(executorQuery))continue;
        const key=(objects??[]).find((x:any)=>x.id===r.object_id)?.name??"Без объекта", who=r.executor||"Не назначен";
        if(groups[key])groups[key].overdue++;if(people[who])people[who].overdue++;overdue++;
      }
      const taskAccess=await db.rpc("user_has_planner_access",{_user_id:user,_org_id:org});
      if(taskAccess.error)throw new Error("Проверка доступа к задачам недоступна.");
      let taskSummary:Record<string,any>|null=null;
      const taskSources:any[]=[];
      if(taskAccess.data===true){
        taskSummary={};let taskTruncated=false;
        for(let offset=0;offset<10000;offset+=1000){
          const tasks=await read(db.from("planner_tasks").select("id,title,assignee_name,object_id,status,due_date,blocked_reason,updated_at")
            .eq("organization_id",org).is("archived_at",null).eq("hidden_auto",false).neq("status","done")
            .or(`is_private.eq.false,created_by.eq.${user},assignee_id.eq.${user}`).order("id").range(offset,offset+999));
          for(const t of tasks??[]){
            if(objectQuery&&!objectIds.has(t.object_id)||executorQuery&&!(t.assignee_name??"").toLowerCase().includes(executorQuery))continue;
            const who=t.assignee_name||"Не назначен";
            const p=taskSummary[who]??={open:0,overdue:0,blocked:0};
            p.open++;if(t.due_date&&t.due_date.slice(0,10)<today)p.overdue++;
            if(t.blocked_reason)p.blocked++;
            if(taskSources.length<10&&t.due_date&&t.due_date.slice(0,10)<today)taskSources.push(t);
          }
          if((tasks?.length??0)<1000)break;
          if(offset===9000)taskTruncated=true;
        }
        if(taskTruncated)truncated=true;
      }
      return {from:from||null,to:to||null,date_zone:"Asia/Yakutsk",count,overdue,taskSummary,taskSources,knownPaidEstimate:Math.round(knownPaid*100)/100,
        knownOutstandingEstimate:Math.round(knownOutstanding*100)/100,unknownPayment,byObject:groups,byExecutor:people,sources,truncated,
        limitations:"Оплаты по проценту заявки являются оценкой. Просрочки по текущим открытым поставкам, независимо от периода заявок."};
    }
    case "validate_invoice":
    case "validate_materials":
    case "validate_logistics": {
      await permit(name==="validate_invoice"?"crm.requests":name==="validate_materials"?"project.material_statements":"erp.shipments");
      const data=input?.data;
      if(!data || typeof data!=="object" || Array.isArray(data) || JSON.stringify(data).length>60000)
        throw new Error("Некорректные исходные данные.");
      return name==="validate_invoice"?validateInvoice(data):name==="validate_materials"?validateMaterials(data):validateLogistics(data);
    }
    case "prepare_request": {
      await permit("crm.requests");
      const can = await db.rpc("user_can_create_requests",{_user_id:user,_org_id:org});
      if (can.error || can.data!==true) throw new Error("Нет права создавать заявки.");
      const description = String(input?.description ?? "").trim().slice(0,500);
      const unit = String(input?.unit ?? "").trim().slice(0,30);
      const quantity = Number(input?.quantity);
      if (!description || !unit || !Number.isFinite(quantity) || quantity<1) throw new Error("Нужны описание, количество и единица.");
      let object_id: string | undefined;
      if (input?.object_id) {
        if (!isUuid(input.object_id)) throw new Error("Некорректный объект.");
        const object = await read(db.from("request_objects").select("id").eq("organization_id",org).eq("id",input.object_id).maybeSingle());
        if (!object) throw new Error("Объект недоступен.");
        object_id=object.id;
      }
      const draft: RequestDraft = { description, quantity, unit, object_id,
        priority: ["Планово","Приоритетно","Аварийно"].includes(input?.priority) ? input.priority : undefined,
        comments: typeof input?.comments==="string" ? input.comments.slice(0,2000) : undefined };
      // Similar descriptions are suggestions for the user to review, never automatic matches.
      const terms = clean(description).split(/\s+/).filter(t => t.length > 3).slice(0, 3);
      if (terms.length) {
        let query = db.from("requests").select("id,description,status").eq("organization_id",org);
        for (const term of terms) query = query.ilike("description", `%${term}%`);
        draft.duplicates = await read(query.order("created_at",{ascending:false}).limit(10));
      }
      if (drafts.length<3) drafts.push(draft);
      return { prepared:true, draft, saved:false };
    }
    default: throw new MaterialAccessError(400,"Неизвестный инструмент.");
  }
}

export const intelligenceToolDomains: Record<string, import("./intelligenceRouting.ts").IntelligenceDomain> = {
  search_requests: "crm", request_details: "crm", prepare_request: "procurement",
  search_suppliers: "procurement", compare_request_offers: "procurement", compare_offers: "international", search_materials: "materials",
  search_warehouse: "materials", search_tasks: "crm", search_documents: "documents", search_knowledge: "knowledge", executive_summary: "executive",
  validate_invoice: "finance", validate_materials: "materials", validate_logistics: "logistics",
};
