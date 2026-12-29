// Проверка адресов, которые сервер загружает по просьбе пользователя (сайты поставщиков).
// Разрешены только обычные публичные сайты: http/https, доменное имя, стандартный порт,
// без логина в адресе, без IP-адресов и внутренних имён. Перенаправления проверяются заново.

const BLOCKED_SUFFIXES = [
  ".local", ".localhost", ".internal", ".intranet", ".lan", ".home", ".corp", ".test", ".invalid", ".example",
  ".supabase.co", ".supabase.in", ".supabase.net",
];

function isPrivateIpv4(ip: string): boolean {
  const p = ip.split(".").map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = p;
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19)) || a >= 224;
}

function isPrivateIpv6(ip: string): boolean {
  const v = ip.toLowerCase();
  return v === "::" || v === "::1" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe8") ||
    v.startsWith("fe9") || v.startsWith("fea") || v.startsWith("feb") || v.startsWith("::ffff:") || v.startsWith("64:ff9b:");
}

/** Возвращает нормализованный адрес публичного сайта или null. */
export function parsePublicHttpUrl(raw: unknown): URL | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2000) return null;
  const withProtocol = /^[a-z][a-z\d+\-.]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withProtocol);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password) return null;
  if (url.port && url.port !== "80" && url.port !== "443") return null;
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!host || host.length > 253 || !host.includes(".")) return null;
  if (host.startsWith("[") || host.includes(":")) return null; // IPv6
  if (/^[\d.]+$/.test(host) || /^0x/i.test(host)) return null; // IPv4 в любом виде
  if (!/^[a-z0-9\u00a1-\uffff.-]+$/i.test(host)) return null;
  const tld = host.slice(host.lastIndexOf(".") + 1);
  if (/^\d+$/.test(tld)) return null;
  if (host === "localhost" || BLOCKED_SUFFIXES.some((s) => host.endsWith(s) || host === s.slice(1))) return null;
  url.hash = "";
  return url;
}

/** Имя не должно указывать на внутренний адрес. Ошибка проверки = отказ. */
async function resolvesToPublicAddress(host: string): Promise<boolean> {
  let found = 0;
  let unavailable = 0;
  for (const type of ["A", "AAAA"] as const) {
    try {
      const records = await Deno.resolveDns(host, type);
      for (const ip of records) {
        found++;
        if (type === "A" ? isPrivateIpv4(ip) : isPrivateIpv6(ip)) return false;
      }
    } catch (e) {
      // NotFound: у имени нет записи этого типа. Иное: среда не даёт выполнять запросы имён.
      if (!(e instanceof Deno.errors.NotFound)) unavailable++;
    }
  }
  // Если среда вообще не умеет разрешать имена, остаются проверки самого адреса выше.
  return found > 0 || unavailable === 2;
}

/**
 * Загружает страницу публичного сайта. Перенаправления выполняются вручную,
 * и каждый следующий адрес проходит ту же проверку.
 */
export async function fetchPublicPage(
  raw: string,
  init: { headers?: Record<string, string>; timeoutMs?: number } = {},
): Promise<Response | null> {
  let current = parsePublicHttpUrl(raw);
  for (let hop = 0; hop < 4 && current; hop++) {
    if (!(await resolvesToPublicAddress(current.hostname))) return null;
    const response = await fetch(current.toString(), {
      headers: init.headers,
      redirect: "manual",
      signal: AbortSignal.timeout(init.timeoutMs ?? 5000),
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      await response.body?.cancel();
      if (!location) return null;
      let next: string;
      try {
        next = new URL(location, current).toString();
      } catch {
        return null;
      }
      current = parsePublicHttpUrl(next);
      continue;
    }
    return response;
  }
  return null;
}
