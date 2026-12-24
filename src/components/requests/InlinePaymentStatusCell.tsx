import { openRequestLogistics } from "@/lib/requestDeliveryReceipt";
import { useState } from "react";
import { Check, Loader2 } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { parseManualPaymentPercent } from "@/lib/manualPaymentPercent";

interface Props {
  requestId: string;
  paymentPercent: number;
}

const STATUS_OPTIONS = [
  {
    label: "Не оплачено",
    value: "not_paid" as const,
    targetPercent: 1,
    className: "text-destructive bg-destructive/10 border-destructive/30",
    dotClass: "bg-destructive",
  },
  {
    label: "Частично оплачено",
    value: "partial" as const,
    targetPercent: 50,
    className: "text-info bg-info/10 border-info/30",
    dotClass: "bg-info",
  },
  {
    label: "Оплачено",
    value: "paid" as const,
    targetPercent: 100,
    className: "text-success bg-success/10 border-success/30",
    dotClass: "bg-success",
  },
];

function resolveStatus(pct: number) {
  if (pct <= 1) return STATUS_OPTIONS[0];
  if (pct >= 100) return STATUS_OPTIONS[2];
  return STATUS_OPTIONS[1];
}

export const InlinePaymentStatusCell = ({ requestId, paymentPercent }: Props) => {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [manualPercent, setManualPercent] = useState(String(paymentPercent));
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const currentStatus = resolveStatus(paymentPercent);

  const handleSelect = async (option: (typeof STATUS_OPTIONS)[number], customPercent?: number) => {
    setSaving(true);
    try {
      let newPercent = customPercent ?? option.targetPercent;
      if (customPercent === undefined && option.value === "partial") {
        if (paymentPercent > 1 && paymentPercent < 100) {
          newPercent = paymentPercent;
        } else {
          newPercent = 50;
        }
      }

      if (newPercent === paymentPercent && newPercent >= 50) {
        setOpen(false);
        openRequestLogistics({ requestId, percent: newPercent });
        return;
      }

      const paymentStatus =
        option.value === "not_paid"
          ? "Не оплачено"
          : option.value === "paid"
          ? "Оплачено"
          : "Частично оплачено";

      const { error } = await supabase
        .from("requests")
        .update({
          payment_percent: newPercent,
          payment_status: paymentStatus,
        })
        .eq("id", requestId);

      if (error) throw error;

      queryClient.invalidateQueries({ queryKey: ["requests"] });
      toast({
        title: "Статус оплаты обновлён",
        description: option.value === "not_paid" ? option.label : `${option.label} (${newPercent}%)`,
      });
      setOpen(false);
      if (newPercent >= 50) openRequestLogistics({ requestId, percent: newPercent });
    } catch (e) {
      console.error(e);
      toast({
        title: "Ошибка",
        description: "Не удалось сохранить статус оплаты",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Popover open={open} onOpenChange={(next) => {
      if (next) setManualPercent(String(paymentPercent));
      setOpen(next);
    }}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-row-action
          onClick={(e) => e.stopPropagation()}
          className={cn(
            "w-full text-left cursor-pointer hover:bg-muted/50 rounded p-0 m-0 transition-colors flex items-center justify-start gap-1",
          )}
          title="Нажмите, чтобы изменить статус оплаты"
        >
          <span
            className={cn(
              "request-payment-badge inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium",
              currentStatus.className,
            )}
          >
            {currentStatus.label}
            {currentStatus.value === "partial" && paymentPercent > 1 && paymentPercent < 100 && (
              <span className="ml-1 opacity-80">{paymentPercent}%</span>
            )}
          </span>
          {saving ? (
            <Loader2 className="h-3 w-3 animate-spin shrink-0" />
          ) : null}
        </button>
      </PopoverTrigger>
      <PopoverContent
        className="w-[220px] p-2 z-[100]"
        align="center"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="space-y-1">
          {STATUS_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => handleSelect(option)}
              disabled={saving}
              className={cn(
                "w-full flex items-center justify-between rounded-md border px-2.5 py-1.5 text-sm transition-colors hover:opacity-90",
                option.className,
                currentStatus.value === option.value && "ring-1 ring-offset-1 ring-current",
                saving && "opacity-50 cursor-not-allowed"
              )}
            >
              <span className="flex items-center gap-2">
                <span
                  className={cn(
                    "h-2 w-2 rounded-full",
                    option.dotClass,
                  )}
                />
                {option.label}
              </span>
              {currentStatus.value === option.value && (
                <Check className="h-3.5 w-3.5" />
              )}
            </button>
          ))}
        </div>
        <form
          className="mt-3 border-t pt-3 space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            const percent = parseManualPaymentPercent(manualPercent);
            if (percent === null || saving) return;
            const option = percent === 0 ? STATUS_OPTIONS[0] : percent === 100 ? STATUS_OPTIONS[2] : STATUS_OPTIONS[1];
            void handleSelect(option, percent);
          }}
        >
          <label className="block text-xs">
            Свой процент оплаты
            <Input
              type="number"
              min={0}
              max={100}
              step={1}
              inputMode="numeric"
              className="mt-1 h-9"
              value={manualPercent}
              onChange={(event) => setManualPercent(event.target.value)}
              disabled={saving}
            />
          </label>
          <Button type="submit" className="w-full" size="sm" disabled={saving || parseManualPaymentPercent(manualPercent) === null}>
            {saving ? "Сохранение…" : "Сохранить процент"}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
};
