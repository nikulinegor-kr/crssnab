// Accept only the canonical 16 kHz mono PCM WAV produced by the client.
export function validProcurementWav(bytes: Uint8Array): boolean {
  if (bytes.length < 46 || bytes.length > 44 + 16000 * 2 * 60 || bytes.length % 2) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (offset: number) => String.fromCharCode(...bytes.subarray(offset, offset + 4));
  return tag(0) === "RIFF" && view.getUint32(4, true) === bytes.length - 8 && tag(8) === "WAVE" &&
    tag(12) === "fmt " && view.getUint32(16, true) === 16 && view.getUint16(20, true) === 1 &&
    view.getUint16(22, true) === 1 && view.getUint32(24, true) === 16000 &&
    view.getUint32(28, true) === 32000 && view.getUint16(32, true) === 2 &&
    view.getUint16(34, true) === 16 && tag(36) === "data" && view.getUint32(40, true) === bytes.length - 44;
}
