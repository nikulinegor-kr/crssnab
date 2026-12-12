import { PDFDocument } from "pdf-lib";

export async function invoiceImageToPdf(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("Браузер не смог открыть изображение. Для ЗРС используйте PNG, JPG, WebP или PDF.");
  });

  try {
    const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Не удалось подготовить изображение счёта");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const jpeg = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Не удалось преобразовать изображение счёта")), "image/jpeg", 0.95);
    });
    const pdf = await PDFDocument.create();
    const image = await pdf.embedJpg(await jpeg.arrayBuffer());
    const size = image.scale(Math.min(595 / image.width, 842 / image.height));
    const page = pdf.addPage([size.width, size.height]);
    page.drawImage(image, { x: 0, y: 0, ...size });
    return new File([new Uint8Array(await pdf.save())], file.name.replace(/\.[^.]+$/, "") + ".pdf", { type: "application/pdf" });
  } finally {
    bitmap.close();
  }
}
