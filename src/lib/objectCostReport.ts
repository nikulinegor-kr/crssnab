export type CostKind = "payment" | "logistics" | "additional" | "refund" | "adjustment";
export type CostEntry = { id: string; request_id: string; kind: CostKind; invoice_slot: number | null; amount: number; entry_date: string; reference: string };
export type CostRequest = {
  id: string; description: string; object_id: string | null; contractor: string | null; executor: string | null;
  request_type: string | null; request_date: string; payment_date: string | null; payment_percent: number | null;
  payment_percentage: number | null; payment_status: string | null; amount: number | null; amount_2: number | null;
  amount_3: number | null; invoice_number: string | null; invoice_number_2: string | null; invoice_number_3: string | null;
};
export type CostObject = { id: string; name: string; contract_number: string | null };
export type CostFilters = { objects: string[]; contract: string; supplier: string; category: string; executor: string; from: string; to: string };
export type CostLine = { request: CostRequest; object: string; contract: string; purchased: number; paid: number; outstanding: number | null;
  logistics: number; additional: number; refunds: number; adjustments: number; estimated: boolean; duplicateInvoice: boolean; entries: CostEntry[] };
const kopecks = (n: number | null | undefined) => Math.round(Number(n || 0) * 100);
const inPeriod = (d: string | null, f: CostFilters) => !!d && (!f.from || d >= f.from) && (!f.to || d <= f.to);
export function buildObjectCosts(requests: CostRequest[], objects: CostObject[], entries: CostEntry[], f: CostFilters): CostLine[] {
  const objectMap = new Map(objects.map(o => [o.id, o]));
  const entryMap = new Map<string, CostEntry[]>();
  for (const e of entries) entryMap.set(e.request_id, [...(entryMap.get(e.request_id) ?? []), e]);
  const result: CostLine[] = [];
  const seenInvoices = new Set<string>();
  // Stable order makes a repeated supplier/invoice visible consistently across refreshes.
  for (const r of [...requests].sort((a,b)=>a.id.localeCompare(b.id))) {
    const o = r.object_id ? objectMap.get(r.object_id) : undefined;
    if ((f.objects.length && !f.objects.includes(r.object_id ?? "")) || (f.contract && o?.contract_number !== f.contract)
      || (f.supplier && r.contractor !== f.supplier) || (f.category && r.request_type !== f.category)
      || (f.executor && r.executor !== f.executor)) continue;
    const all = entryMap.get(r.id) ?? [], period = all.filter(e => inPeriod(e.entry_date, f));
    const purchaseInPeriod = inPeriod(r.request_date, f);
    const legacyPaid = !all.some(e => e.kind === "payment") && inPeriod(r.payment_date, f);
    if (!purchaseInPeriod && !period.length && !legacyPaid) continue;
    const numbers=[r.invoice_number,r.invoice_number_2,r.invoice_number_3];
    let duplicateInvoice=false;
    const slots = [r.amount, r.amount_2, r.amount_3].map((amount,i)=>{
      const number=numbers[i]?.trim().toLocaleLowerCase("ru"), supplier=r.contractor?.trim().toLocaleLowerCase("ru");
      const key=number&&supplier ? JSON.stringify([supplier,number]) : "";
      if(key&&seenInvoices.has(key)){duplicateInvoice=true;return 0;}
      if(key && amount)seenInvoices.add(key);
      return kopecks(amount);
    });
    const total = slots.reduce((a,b) => a+b, 0);
    const payments = all.filter(e => e.kind === "payment");
    const percent = r.payment_percent;
    const knownPercent = percent != null && Number.isFinite(Number(percent)) && Number(percent) >= 0 && Number(percent) <= 100;
    const estimated = !payments.length && knownPercent && total > 0;
    const paidAll = payments.length ? payments.reduce((s,e) => s+kopecks(e.amount),0) : estimated ? Math.round(total*Number(percent)/100) : 0;
    const sum = (kind: CostKind) => period.filter(e => e.kind === kind).reduce((s,e) => s+kopecks(e.amount),0)/100;
    result.push({ request:r, object:o?.name ?? "Без объекта", contract:o?.contract_number ?? "",
      purchased:purchaseInPeriod ? total/100 : 0, paid:payments.length ? sum("payment") : legacyPaid && estimated ? paidAll/100 : 0,
      outstanding:payments.length || knownPercent ? Math.max(0,total-paidAll)/100 : null,
      logistics:sum("logistics"), additional:sum("additional"), refunds:sum("refund"), adjustments:sum("adjustment"), estimated, duplicateInvoice, entries:period });
  }
  return result.sort((a,b) => a.object.localeCompare(b.object,"ru") || a.request.description.localeCompare(b.request.description,"ru"));
}
export function costTotals(rows: CostLine[]) {
  const keys = ["purchased","paid","logistics","additional","refunds","adjustments"] as const;
  const totals = Object.fromEntries(keys.map(k => [k, rows.reduce((s,r) => s+kopecks(r[k]),0)/100])) as Record<typeof keys[number],number>;
  return { ...totals, net: Math.round((totals.purchased+totals.logistics+totals.additional-totals.refunds+totals.adjustments)*100)/100 };
}
