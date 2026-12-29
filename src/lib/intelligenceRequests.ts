const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function intelligenceRequestIds(search: string, stateIds: unknown = []): string[] {
  const fromUrl = new URLSearchParams(search).getAll("request");
  const ids = fromUrl.length ? fromUrl : Array.isArray(stateIds) ? stateIds : [];
  return [...new Set(ids.filter((id): id is string => typeof id === "string" && uuid.test(id)))].slice(0, 20);
}

export function intelligenceRequestPath(ids: string[]): string {
  const params = new URLSearchParams();
  for (const id of intelligenceRequestIds("", ids)) params.append("request", id);
  const query = params.toString();
  return "/intelligence" + (query ? `?${query}` : "");
}
