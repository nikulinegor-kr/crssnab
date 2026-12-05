import { ExternalLink } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { getCarrierTracker } from "@/lib/carrierTracking";

interface Props {
  carrier: string | null | undefined;
  ttn: string | null | undefined;
  className?: string;
}

/** Копирует ТТН и открывает страницу отслеживания перевозчика. */
export const TrackCargoButton = ({ carrier, ttn, className }: Props) => {
  const value = ttn?.trim();
  if (!value) return null;
  const tracker = getCarrierTracker(carrier, value);
  if (!tracker) return null;

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    // Открываем окно синхронно, чтобы браузер не заблокировал его.
    window.open(tracker.url, "_blank", "noopener,noreferrer");
    if (!navigator.clipboard) {
      toast({ title: "Открыто отслеживание", description: `Номер для отслеживания: ${value}` });
      return;
    }
    void navigator.clipboard.writeText(value).then(
      () => toast({ title: "Номер для отслеживания скопирован", description: tracker.direct ? undefined : "Вставьте номер на сайте перевозчика." }),
      () => toast({ title: "Не удалось скопировать номер", description: `Номер для отслеживания: ${value}`, variant: "destructive" }),
    );
  };

  return (
    <button
      type="button"
      data-row-action
      onClick={handleClick}
      title={`Отследить груз (${carrier})`}
      aria-label="Отследить груз"
      className={cn(
        "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-primary",
        className
      )}
    >
      <ExternalLink className="h-3.5 w-3.5" />
    </button>
  );
};
