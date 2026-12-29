import { extractOfferPricing, type RequestOfferPricing } from "./requestOfferPricing";
import { supabase } from "@/integrations/supabase/client";
import { requestAttachmentPath, isRequestImage } from "./requestAttachment";

export const isOfferStatus = (status?: string | null) => status?.trim().toUpperCase() === "КП";

export interface RequestOffer extends RequestOfferPricing {
  id: string;
  supplier: string;
  total: number | null;
  currency: string;
  rate: number | null;
  terms: string;
  destination?: string;
  basket: string;
  filename?: string;
  url?: string;
  file?: File;
}

export function offerRecords(offers: RequestOffer[]) {
  return offers.map(({ file, ...record }) => record);
}

export async function uploadOfferFiles(requestId: string, offers: RequestOffer[]) {
  return Promise.all(offers.map(async offer => {
    if (!offer.file) return offer;
    const storage = supabase.storage.from("request-documents");
    const path = requestAttachmentPath(requestId, offer.file.name);
    const { error } = await storage.upload(path, offer.file);
    if (error) throw error;
    return { ...offer, file: undefined, url: storage.getPublicUrl(path).data.publicUrl };
  }));
}

export async function recognizeRequestOffer(file: File) {
  const body: Record<string, unknown> = { mode: "offer", fileName: file.name, fileType: file.type };
  if (/\.(xlsx?|csv|ods)$/i.test(file.name)) {
    const xlsx = await import("xlsx");
    const book = xlsx.read(await file.arrayBuffer());
    body.textContent = book.SheetNames.map(name => xlsx.utils.sheet_to_csv(book.Sheets[name])).join("\n");
  } else {
    if (!/\.pdf$/i.test(file.name) && !isRequestImage(file)) throw new Error("Выберите PDF, изображение или таблицу.");
    body.file = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("Не удалось прочитать файл"));
      reader.readAsDataURL(file);
    });
  }
  const { data, error } = await supabase.functions.invoke("recognize-invoice", { body: { ...body, organizationId: localStorage.getItem("currentOrganizationId") } });
  if (error || data?.error) throw new Error("Не удалось распознать КП. Заполните поля вручную.");
  const items = Array.isArray(data?.items) ? data.items : [];
  const basket = items.length > 0 && items.every(item => item.article && Number(item.quantity) > 0)
    ? items.map(item => `${String(item.article).trim().toUpperCase()} × ${item.quantity}`).sort().join("; ") : "";
  return {
    supplier: typeof data?.contractor === "string" ? data.contractor : "",
    total: typeof data?.amount === "number" && data.amount > 0 ? data.amount : null,
    currency: typeof data?.currency === "string" ? data.currency : "",
    destination: typeof data?.destination === "string" ? data.destination : "",
    terms: typeof data?.terms === "string" ? data.terms : "",
    basket,
    ...extractOfferPricing(data),
  };
}
