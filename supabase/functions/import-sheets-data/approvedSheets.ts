// Импорт читает Google-таблицы общим служебным аккаунтом, поэтому идентификатор из запроса
// сам по себе ничего не разрешает: таблица должна быть закреплена за организацией на сервере.
export const SPREADSHEET_ID_RE = /^[A-Za-z0-9_-]{20,120}$/;

export interface ApprovedSheet {
  organization_id: string;
  spreadsheet_id: string;
}

/** Возвращает закреплённый идентификатор таблицы или null. Сравнение точное, без нормализации. */
export function resolveApprovedSheet(
  approved: readonly ApprovedSheet[] | null | undefined,
  organizationId: string,
  requestedId: unknown,
): string | null {
  if (typeof requestedId !== "string" || !SPREADSHEET_ID_RE.test(requestedId)) return null;
  const match = (approved ?? []).find(
    (row) => row.organization_id === organizationId && row.spreadsheet_id === requestedId,
  );
  return match ? match.spreadsheet_id : null;
}
