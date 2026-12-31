export type SearchSource = { title: string; url: string };
export function publicProductQuery(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const q = value.trim().replace(/\s+/g, " ");
  // A user must explicitly approve this public product description before searching.
  if (q.length < 3 || q.length > 200 || /[\r\n@]|https?:|www\.|\b\d{10,}\b|(?:ИНН|КПП|БИК|сч[её]т|договор|пароль)\s*[:№\d]/iu.test(q)) return null;
  return q;
}
export function searchSources(output: unknown): SearchSource[] {
  const found = new Map<string, SearchSource>();
  if (!Array.isArray(output)) return [];
  const add=(value:unknown,title:unknown)=>{
    if(typeof value!=="string")return;
    try {
      const url=new URL(value);
      if(url.protocol!=="https:"||url.username||url.password||!url.hostname.includes("."))return;
      found.set(url.href,{url:url.href,title:String(title||url.hostname).slice(0,200)});
    } catch { /* ignore malformed source */ }
  };
  for (const item of output) {
    if(item?.type==="web_search_call"&&item.status==="completed"&&item.action?.type==="search"){
      for(const source of Array.isArray(item.action.sources)?item.action.sources:[])add(source?.url,source?.title);
    }
    if (item?.type !== "message" || !Array.isArray(item.content)) continue;
    for (const part of item.content) for (const a of part.annotations ?? []) {
      if (a.type !== "url_citation" || typeof a.url !== "string") continue;
      try {
        const url = new URL(a.url);
        if (url.protocol !== "https:" || url.username || url.password || !url.hostname.includes(".")) continue;
        found.set(url.href, { url: url.href, title: String(a.title || url.hostname).slice(0,200) });
      } catch { /* discard malformed citations */ }
    }
  }
  return [...found.values()].slice(0,20);
}
export function completedSearch(status: unknown, output: unknown) {
  if (status !== "completed" || !Array.isArray(output)) return null;
  const text = output.filter(o => o?.type === "message").flatMap(o => Array.isArray(o.content) ? o.content : [])
    .filter(p => p?.type === "output_text" && typeof p.text === "string").map(p => p.text).join("\n");
  const sources = searchSources(output);
  return text.trim() && sources.length ? { text, sources } : null;
}
export function rfqDraft(product: string, quantity: unknown, unit: unknown) {
  return `Добрый день! Просим предоставить коммерческое предложение на ${product}${quantity ? ` в количестве ${quantity} ${unit || ""}` : ""}. Укажите производителя, артикул, цену с НДС, наличие, срок и условия поставки, условия оплаты. Спасибо!`;
}
