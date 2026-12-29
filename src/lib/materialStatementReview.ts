import { validateMaterials } from "../../supabase/functions/_shared/intelligenceValidators";

type MaterialRow = {
  name: string;
  quantity: number | null;
  unit: string | null;
  standard: string | null;
  type_mark: string | null;
  item_type: string | null;
};

export function reviewMaterialStatement(rows: MaterialRow[]) {
  const result = validateMaterials({
    items: rows.map(row => ({
      name: row.name, quantity: row.quantity, unit: row.unit,
      gost: row.standard, type: row.type_mark, category: row.item_type,
      merge: false,
    })),
  });
  const issues = rows.flatMap((row, index) => {
    const messages = [];
    if (!row.name.trim()) messages.push("Нет наименования.");
    if (result.rows[index].quantity == null || row.quantity == null || row.quantity < 0)
      messages.push("Проверьте количество.");
    if (!row.unit?.trim()) messages.push("Укажите единицу измерения.");
    return messages.length ? [{ index, name: row.name, messages }] : [];
  });
  return { count: rows.length, issues };
}
