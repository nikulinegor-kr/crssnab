import { Button } from "@/components/ui/button";

export function NumberPresets({ label, values, value, suffix = "", disabled, onChange }: {
  label: string;
  values: readonly number[];
  value: number | null | undefined;
  suffix?: string;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1">
      {values.map(option => (
        <Button
          key={option}
          type="button"
          size="sm"
          variant={value === option ? "default" : "outline"}
          aria-pressed={value === option}
          disabled={disabled}
          className="h-9 min-w-9 px-2 tabular-nums"
          onClick={() => onChange(option)}
        >
          {option}{suffix}
        </Button>
      ))}
    </div>
  );
}
