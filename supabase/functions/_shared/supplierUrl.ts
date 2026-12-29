// Supplier websites are fetched by a fixed reader service, never by an arbitrary
// URL from the caller. Hosts must be explicitly approved in server settings.
export function supplierUrl(raw: unknown, allowedHosts: string[]): string | null {
  if (typeof raw !== "string" || raw.length > 2048) return null;
  try {
    const value = raw.trim();
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== "https:" || url.username || url.password || url.port ||
        !/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/.test(host) ||
        !allowedHosts.map(h => h.trim().toLowerCase()).includes(host)) return null;
    url.hash = "";
    return url.toString();
  } catch { return null; }
}
export function supplierHosts() {
  return (Deno.env.get("CRSS_SUPPLIER_ALLOWED_HOSTS") ?? "").split(",").filter(Boolean);
}
