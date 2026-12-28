import { MaterialAccessError } from "./materialStatementAccess.ts";
export function invoiceInput(body: unknown) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new MaterialAccessError(400, "Некорректный документ.");
  const input = body as Record<string, unknown>;
  const text = typeof input.textContent === "string" ? input.textContent : "";
  const file = typeof input.file === "string" ? input.file : "";
  if (text.length > 200000 || file.length > 28000000) throw new MaterialAccessError(413, "Документ слишком большой.");
  const common = {
    fileName: typeof input.fileName === "string" ? input.fileName.slice(0, 255) : "",
    fileType: typeof input.fileType === "string" ? input.fileType.slice(0, 100) : "",
    mode: typeof input.mode === "string" ? input.mode : "",
    prepareForZrs: input.prepareForZrs === true,
  };
  if (text) return { ...common, textContent: text, file: undefined };
  // Accept only local base64 data URLs. Never forward arbitrary URLs to the provider.
  const match = /^data:(application\/pdf|image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/i.exec(file);
  if (!match || match[2].length % 4 !== 0) throw new MaterialAccessError(400, "Загрузите PDF или изображение в формате PNG, JPEG или WebP.");
  return { ...common, file: `data:${match[1].toLowerCase()};base64,${match[2]}`, textContent: undefined };
}
