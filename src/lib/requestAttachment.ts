const imageExtensions = ".jpg,.jpeg,.png,.webp,.gif,.bmp,.tif,.tiff,.heic,.heif,.avif";
export const requestImageAccept = `image/*,${imageExtensions}`;
export const requestDocumentAccept = `${requestImageAccept},.pdf,.doc,.docx,.odt,.rtf,.xls,.xlsx,.ods,.csv,.txt`;

export function isRequestImage(file: { name: string; type?: string }) {
  return file.type?.startsWith("image/") || imageExtensions.split(",").some(extension => file.name.toLowerCase().endsWith(extension));
}

export function requestAttachmentPath(requestId: string, filename: string) {
  const cleaned = filename.normalize("NFKC").replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^_+/, "");
  const safeName = cleaned.startsWith(".") ? `file${cleaned}` : cleaned || "file";
  return `${requestId}/${crypto.randomUUID()}-${safeName}`;
}
