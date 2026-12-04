import { useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const DENSITY_STORAGE_KEY = "requests-table-density";
export type RowDensity = "compact" | "normal" | "roomy";

export function useWorkspaceTableDensity() {
  const [density, setDensity] = useState<RowDensity>(() => {
    const saved = localStorage.getItem(DENSITY_STORAGE_KEY);
    return saved === "normal" || saved === "roomy" ? saved : "compact";
  });
  return {
    density,
    setDensity: (value: RowDensity) => {
      setDensity(value);
      localStorage.setItem(DENSITY_STORAGE_KEY, value);
    },
  };
}

export function WorkspaceTableDensity({ density, setDensity }: ReturnType<typeof useWorkspaceTableDensity>) {
  return (
    <Select value={density} onValueChange={setDensity}>
      <SelectTrigger aria-label="Плотность таблицы" className="w-auto min-w-28"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="compact">Плотно</SelectItem>
        <SelectItem value="normal">Обычно</SelectItem>
        <SelectItem value="roomy">Свободно</SelectItem>
      </SelectContent>
    </Select>
  );
}
