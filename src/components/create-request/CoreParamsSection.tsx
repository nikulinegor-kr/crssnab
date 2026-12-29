import { useState, useEffect } from "react";
import { UseFormReturn } from "react-hook-form";
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { ObjectSelectWithAdd } from "@/components/ObjectSelectWithAdd";
import { EquipmentSelectWithAdd } from "@/components/EquipmentSelectWithAdd";
import { RequestPriorityField } from "./StatusResponsiblesSection";
import { FormSectionCard } from "./FormSectionCard";
import { CalendarDays, Wrench, FolderOpen } from "lucide-react";
import { useProjectOptions } from "@/hooks/useProjects";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface CoreParamsSectionProps {
  form: UseFormReturn<any>;
  objectsData: Array<{ id: string; name: string }> | undefined;
  currentOrgId: string | null;
  disabled?: boolean;
  objectRequired?: boolean;
  priorities: string[];
  /** Показывать выбор проекта (родительской заявки) */
  showProjectField?: boolean;
}

export const CoreParamsSection = ({
  form,
  objectsData,
  currentOrgId,
  disabled = false,
  objectRequired = false,
  priorities,
  showProjectField = false,
}: CoreParamsSectionProps) => {
  const { data: projectOptions = [] } = useProjectOptions();
  const objectId = form.watch("object_id");
  const currentEquipmentId = form.watch("equipment_id");
  const [repairPurpose, setRepairPurpose] = useState<string>(
    currentEquipmentId ? "equipment" : "general"
  );

  // Determine if selected object is the repair object
  const selectedObject = objectsData?.find((o) => o.id === objectId);
  const isRepairObject = selectedObject?.name?.toLowerCase().includes("ремонт") ?? false;

  // Sync repairPurpose when equipment_id is loaded from form defaults (edit mode)
  useEffect(() => {
    if (currentEquipmentId && isRepairObject) {
      setRepairPurpose("equipment");
    }
  }, [currentEquipmentId, isRepairObject]);

  // Clear equipment when switching away from repair object or changing purpose
  useEffect(() => {
    if (!isRepairObject) {
      form.setValue("equipment_id", "");
    }
  }, [isRepairObject]);

  return (
    <FormSectionCard
      bare
      title="Основные параметры"
      icon={<CalendarDays className="h-4 w-4 text-muted-foreground" />}
    >
      <div className="req-flat request-mobile-stack request-date-object grid grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-3">
        <FormField
          control={form.control}
          name="object_id"
          render={({ field }) => (
            <FormItem className="req-a-object">
              <FormLabel className="text-xs">Объект{objectRequired ? " *" : ""}</FormLabel>
              <FormControl>
                <ObjectSelectWithAdd
                  value={field.value || ""}
                  onChange={field.onChange}
                  objects={objectsData}
                  organizationId={currentOrgId}
                  disabled={disabled}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <RequestPriorityField form={form} priorities={priorities} disabled={disabled} />
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)] gap-2">
          <FormField control={form.control} name="quantity" render={({field}) => (
            <FormItem><FormLabel className="text-xs">Количество</FormLabel><FormControl>
              <Input type="number" min={1} step="any" disabled={disabled} value={field.value ?? ""}
                onChange={e => field.onChange(e.target.value === "" ? null : Number(e.target.value))} />
            </FormControl><FormMessage /></FormItem>
          )} />
          <FormField control={form.control} name="unit" render={({field}) => (
            <FormItem><FormLabel className="text-xs">Ед. изм.</FormLabel><FormControl>
              <Input disabled={disabled} {...field} value={field.value ?? ""} />
            </FormControl><FormMessage /></FormItem>
          )} />
        </div>
        <FormField
          control={form.control}
          name="request_date"
          render={({ field }) => (
            <FormItem className="req-a-date min-w-0 w-full max-w-full">
              <FormLabel className="text-xs">Дата заявки *</FormLabel>
              <FormControl>
                <Input
                  type="date"
                  className="request-date-input h-9 min-w-0 w-full max-w-full text-sm"
                  title="Дата создания заявки"
                  disabled={disabled}
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />


      </div>

      {(showProjectField || isRepairObject) && (
      <details className="req-a-proj request-disclosure" open={!!form.watch("parent_request_id") || isRepairObject || undefined}>
        <summary>Проект и назначение</summary>
      {showProjectField && (
        <div className="mt-3">
          <FormField
            control={form.control}
            name="parent_request_id"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="flex items-center gap-1 text-xs">
                  <FolderOpen className="h-3.5 w-3.5 text-muted-foreground" />
                  Проект
                </FormLabel>
                <Select
                  value={field.value || "none"}
                  onValueChange={(v) => field.onChange(v === "none" ? "" : v)}
                  disabled={disabled}
                >
                  <FormControl>
                    <SelectTrigger className="h-9 text-sm">
                      <SelectValue placeholder="Самостоятельная заявка" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="none">Самостоятельная заявка</SelectItem>
                    {projectOptions.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.description || "Без названия"}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
      )}

      {isRepairObject && (
        <div className="mt-3 space-y-3">
          <FormSectionCard
            title="Назначение ремонта"
            icon={<Wrench className="h-4 w-4 text-muted-foreground" />}
          >
            <RadioGroup
              value={repairPurpose}
              onValueChange={(value) => { setRepairPurpose(value); if (value === "general") form.setValue("equipment_id", "", { shouldDirty: true }); }}
              className="flex flex-col gap-2"
              disabled={disabled}
            >
              <div className="flex items-center gap-2">
                <RadioGroupItem value="general" id="repair-general" />
                <Label htmlFor="repair-general" className="text-sm font-normal cursor-pointer">
                  Общие нужды
                </Label>
              </div>
              <div className="flex items-center gap-2">
                <RadioGroupItem value="equipment" id="repair-equipment" />
                <Label htmlFor="repair-equipment" className="text-sm font-normal cursor-pointer">
                  Относимость к технике
                </Label>
              </div>
            </RadioGroup>

            {repairPurpose === "equipment" && (
              <div className="mt-3">
                <FormField
                  control={form.control}
                  name="equipment_id"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs">Техника</FormLabel>
                      <FormControl>
                        <EquipmentSelectWithAdd
                          value={field.value || ""}
                          onChange={field.onChange}
                          organizationId={currentOrgId}
                          disabled={disabled}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            )}
          </FormSectionCard>
        </div>
      )}
      </details>
      )}
    </FormSectionCard>
  );
};
