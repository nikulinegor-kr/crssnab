import { X } from "lucide-react";
import { Button } from "@/components/ui/button";

export function WorkspaceFilters({ count, items, onReset }: {
  count?: number;
  items: { label: string; clear: () => void }[];
  onReset: () => void;
}) {
  return (
    <div role="group" aria-label="Активные фильтры" className="flex flex-wrap items-center gap-2">
      {count !== undefined && <span role="status" className="text-xs text-muted-foreground">Найдено: {count}</span>}
      {items.map(item => (
        <span key={item.label} className="work-filter-chip">
          <span className="min-w-0">{item.label}</span>
          <Button type="button" size="icon" variant="ghost" className="size-8 shrink-0 rounded-full [@media(pointer:coarse)]:size-11"
            aria-label={`Убрать фильтр «${item.label}»`} onClick={item.clear}>
            <X className="size-4" aria-hidden />
          </Button>
        </span>
      ))}
      {items.length > 0 && <Button type="button" size="sm" variant="ghost" onClick={onReset}>Сбросить все фильтры</Button>}
    </div>
  );
}
