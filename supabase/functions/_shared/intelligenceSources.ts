import { isUuid } from "./materialStatementAccess.ts";
export type IntelligenceSource = { id: string; label: string; kind: "request" | "supplier" | "document" | "knowledge" | "warehouse" | "task" | "material"; updatedAt?: string };
export function collectIntelligenceSources(tool: string, input: any, result: any): IntelligenceSource[] {
  const kind = tool === "executive_summary" || tool === "search_requests" || tool === "request_details" || tool === "compare_request_offers" ? "request"
    : tool === "search_suppliers" ? "supplier" : tool === "search_documents" ? "document"
    : tool === "search_materials" ? "material" : tool === "search_knowledge" ? "knowledge" : tool === "search_warehouse" ? "warehouse" : tool === "search_tasks" ? "task" : null;
  if (!kind) return [];
  const rows = tool === "request_details" ? [{ id: input?.id, description: "Заявка", ...((input?.section === "details" && result) || {}) }]
    : tool === "compare_request_offers" ? [{id:result?.request_id,description:result?.description}]
    : tool === "executive_summary" ? result?.sources ?? [] : Array.isArray(result) ? result : [];
  const taskSources: IntelligenceSource[] = tool === "executive_summary" ? (result?.taskSources??[])
    .filter((r:any)=>r&&isUuid(r.id)).map((r:any)=>({id:r.id,kind:"task",label:String(r.title??"Задача").slice(0,160),updatedAt:r.updated_at})) : [];
  return [...rows.filter((r: any) => r && isUuid(r.id)).map((r: any) => ({
    id: r.id, kind, label: String(r.description ?? r.name ?? r.title ?? "Источник").slice(0, 160),
    ...(typeof r.updated_at === "string" || typeof r.created_at === "string" ? { updatedAt: r.updated_at ?? r.created_at } : {}),
  })), ...taskSources];
}
export function sourceAppendix(sources: IntelligenceSource[]) {
  const unique = [...new Map(sources.map(s => [s.kind + ":" + s.id, s])).values()].slice(0, 30);
  if (!unique.length) return "";
  const escape = (s: string) => s.replace(/[\[\]()*_\\`<>\r\n]/g, " ");
  return "\n\n**Источники CRM**\n" + unique.map(s => {
    const label = escape(s.label);
    const date = s.updatedAt ? ` · ${escape(s.updatedAt.slice(0, 10))}` : "";
    return s.kind === "material" ? `- [${label}](/material-statements)${date}` : s.kind === "warehouse" ? `- [${label}](/warehouse)${date}` : s.kind === "task" ? `- [${label}](/tasks)${date}` : s.kind === "request" ? `- [${label}](/requests/${s.id})${date}`
      : `- ${label} · ${s.kind === "supplier" ? "Поставщик" : s.kind === "document" ? "Документ" : "База знаний"}${date} · ${s.id}`;
  }).join("\n");
}
