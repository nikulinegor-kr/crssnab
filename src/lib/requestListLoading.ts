/** Publish a small preview, but resolve only with the complete list. */
export async function loadRequestList<T>(
  fetchPage: (from: number, to: number) => Promise<T[]>,
  onPreview?: (rows: T[]) => void,
): Promise<T[]> {
  const rows: T[] = [];
  let size = onPreview ? 100 : 1000;
  while (true) {
    const page = await fetchPage(rows.length, rows.length + size - 1);
    if (!page.length) return rows;
    rows.push(...page);
    if (onPreview && rows.length === page.length) onPreview([...rows]);
    // Advance by the actual response length: the server cap may be below 1000.
    size = 1000;
  }
}