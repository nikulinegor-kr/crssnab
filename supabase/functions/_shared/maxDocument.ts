// Accept only existing request attachment layouts. Storage is read with the caller's JWT.
export function maxDocumentPath(raw: unknown, base: string, id: string, number?: string | null) {
  if (typeof raw !== "string" || /\\|[\x00-\x1f]|(?:^|\/)(?:\.|%2e){1,2}(?:\/|$)/i.test(raw)) return null;
  try {
    const url = new URL(raw);
    if (url.origin !== new URL(base).origin || url.username || url.password) return null;
    const match = url.pathname.match(/^\/storage\/v1\/object\/(?:public|authenticated|sign)\/request-documents\/([^/]+)\/([^/]+)$/);
    if (!match) return null;
    const parts = match.slice(1).map(decodeURIComponent);
    if (parts.some(p => /[\\/%\x00-\x1f]/.test(p) || p === "." || p === "..")) return null;
    return parts[0] === id || parts[0] === number ? parts.join("/") : null;
  } catch { return null; }
}
