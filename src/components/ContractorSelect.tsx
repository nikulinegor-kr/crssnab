import { forwardRef, useId, useState, useMemo, type ComponentPropsWithoutRef } from "react";
import { Plus, X, Trash2, Pencil, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

import { cn } from "@/lib/utils";
import { formatCompanyName, normalizeForComparison } from "@/lib/companyFormat";
import { useToast } from "@/hooks/use-toast";

interface ContractorSelectProps extends Pick<ComponentPropsWithoutRef<"button">, "id" | "aria-describedby" | "aria-invalid" | "aria-label"> {
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  onAddNew?: (name: string, extra: { phone: string; nomenclature: string; inn?: string }) => Promise<void>;
  suggestedInn?: string | null;
  onDelete?: (value: string) => Promise<void>;
  onEdit?: (id: string, newName: string) => Promise<void>;
  disabled?: boolean;
  placeholder?: string;
  required?: boolean;
}

export const ContractorSelect = forwardRef<HTMLButtonElement, ContractorSelectProps>(function ContractorSelect({
  value,
  onChange,
  options,
  onAddNew,
  suggestedInn,
  onDelete,
  onEdit,
  disabled = false,
  placeholder = "Выбрать из списка",
  required = false,
  ...triggerProps
}, ref) {
  const { toast } = useToast();
  const choiceDescriptionId = useId();
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newNomenclature, setNewNomenclature] = useState("");
  const [newInn, setNewInn] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeOption, setActiveOption] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState<{ value: string; label: string } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [editItem, setEditItem] = useState<{ value: string; label: string } | null>(null);
  const [editName, setEditName] = useState("");
  const [isEditing, setIsEditing] = useState(false);

  // Сортировка по алфавиту
  const sortedOptions = useMemo(() => {
    return [...options].sort((a, b) => a.label.localeCompare(b.label, 'ru'));
  }, [options]);

  const filteredOptions = useMemo(() => {
    return searchQuery
      ? sortedOptions.filter((opt) =>
          opt.label.toLowerCase().includes(searchQuery.toLowerCase())
        )
      : sortedOptions;
  }, [sortedOptions, searchQuery]);

  // Проверка дубликата
  const checkDuplicate = (name: string, excludeId?: string): boolean => {
    const normalized = normalizeForComparison(name);
    return options.some(
      (opt) =>
        normalizeForComparison(opt.label) === normalized && opt.value !== excludeId
    );
  };

  const isUuid = (v: string) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);

  const handleSelect = (selectedLabel: string) => {
    onChange(selectedLabel);
    setIsSearchOpen(false);
    setSearchQuery("");
  };

  const handleClear = () => {
    onChange("");
  };

  const handleAddNew = async () => {
    if (!newName.trim() || !onAddNew) return;

    if (!newPhone.trim() || !newNomenclature.trim()) {
      toast({
        title: "Заполните обязательные поля",
        description: "Укажите телефон и номенклатуру поставщика",
        variant: "destructive",
      });
      return;
    }

    const formattedName = formatCompanyName(newName.trim());

    // Проверка на дубликат
    if (checkDuplicate(formattedName)) {
      toast({
        title: "Ошибка",
        description: "Контрагент с таким названием уже существует",
        variant: "destructive",
      });
      return;
    }

    setIsAdding(true);
    try {
      await onAddNew(formattedName, { phone: newPhone.trim(), nomenclature: newNomenclature.trim(), inn: newInn.trim() || undefined });
      onChange(formattedName);
      setIsAddOpen(false);
      setNewName("");
      setNewPhone("");
      setNewNomenclature("");
      setNewInn("");
    } finally {
      setIsAdding(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteConfirm || !onDelete) return;

    setIsDeleting(true);
    try {
      await onDelete(deleteConfirm.value);
      if (value === deleteConfirm.label) {
        onChange("");
      }
      setDeleteConfirm(null);
    } catch (error: any) {
      toast({
        title: "Ошибка",
        description: error?.message || "Не удалось удалить контрагента",
        variant: "destructive",
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleEdit = async () => {
    if (!editItem || !onEdit || !editName.trim()) return;

    const formattedName = formatCompanyName(editName.trim());

    // Проверка на дубликат (исключая текущий элемент)
    if (checkDuplicate(formattedName, editItem.value)) {
      toast({
        title: "Ошибка",
        description: "Контрагент с таким названием уже существует",
        variant: "destructive",
      });
      return;
    }

    setIsEditing(true);
    try {
      await onEdit(editItem.value, formattedName);
      if (value === editItem.label) {
        onChange(formattedName);
      }
      setEditItem(null);
      setEditName("");
    } catch (error: any) {
      toast({
        title: "Ошибка",
        description: error?.message || "Не удалось обновить контрагента",
        variant: "destructive",
      });
    } finally {
      setIsEditing(false);
    }
  };

  const openEditDialog = (option: { value: string; label: string }) => {
    setEditItem(option);
    setEditName(option.label);
  };

  const highlighted = filteredOptions.find(option => option.value === activeOption) ?? filteredOptions[0];

  return (
    <div className="flex w-full min-w-0 gap-2">
      {/* Основное поле с выбранным значением - клик открывает список */}
      <Dialog open={isSearchOpen} onOpenChange={setIsSearchOpen}>
        <div className="flex min-w-0 flex-1 items-center gap-1">
          <span id={choiceDescriptionId} className="sr-only">{value ? `Выбрано: ${value}.` : "Контрагент не выбран."}{required && " Обязательное поле."}</span>
          <DialogTrigger asChild>
            <Button ref={ref} {...triggerProps} type="button" variant="outline" disabled={disabled}
              aria-describedby={[triggerProps["aria-describedby"], choiceDescriptionId].filter(Boolean).join(" ")}
              aria-label={triggerProps["aria-label"] ?? (triggerProps.id ? undefined : placeholder)}
              className={cn("h-auto min-h-11 min-w-0 flex-1 justify-start whitespace-normal text-left [overflow-wrap:anywhere]",
                !value && "text-muted-foreground")}>
              {value || placeholder}
            </Button>
          </DialogTrigger>
          {value && !disabled && (
            <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0"
              aria-label="Очистить контрагента" onClick={handleClear}>
              <X className="size-4" />
            </Button>
          )}
        </div>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>Поиск контрагента</DialogTitle>
            <DialogDescription>
              Найдите контрагента из списка
            </DialogDescription>
          </DialogHeader>
          <Command shouldFilter={false} value={activeOption} onValueChange={setActiveOption} className="border rounded-lg">
            <CommandInput aria-label="Поиск контрагента" placeholder="Поиск контрагента…"
              value={searchQuery} onValueChange={setSearchQuery} />
            <CommandList className="max-h-[min(18rem,40dvh)]">
              <CommandEmpty>Ничего не найдено</CommandEmpty>
              <CommandGroup>
                {filteredOptions.map(option => (
                  <CommandItem key={option.value} value={option.value}
                    onSelect={() => handleSelect(option.label)} className="min-h-11 gap-2 [overflow-wrap:anywhere]">
                    <Check aria-hidden className={cn("size-4 shrink-0", value === option.label ? "opacity-100" : "opacity-0")} />
                    {option.label}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
          {highlighted && isUuid(highlighted.value) && (onEdit || onDelete) && (
            <div role="group" aria-label={`Действия с контрагентом «${highlighted.label}»`} className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">{highlighted.label}</span>
              {onEdit && <Button type="button" variant="outline" size="icon" className="size-11"
                aria-label={`Редактировать контрагента «${highlighted.label}»`}
                onClick={() => { setIsSearchOpen(false); openEditDialog(highlighted); }}>
                <Pencil className="size-4" />
              </Button>}
              {onDelete && <Button type="button" variant="outline" size="icon" className="size-11 text-destructive"
                aria-label={`Удалить контрагента «${highlighted.label}»`}
                onClick={() => { setIsSearchOpen(false); setDeleteConfirm(highlighted); }}>
                <Trash2 className="size-4" />
              </Button>}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Диалог редактирования */}
      <Dialog open={!!editItem} onOpenChange={(open) => !open && setEditItem(null)}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>Редактировать контрагента</DialogTitle>
            <DialogDescription>
              Измените название контрагента
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Input
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                placeholder="Название контрагента"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleEdit();
                  }
                }}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setEditItem(null);
                setEditName("");
              }}
              disabled={isEditing}
            >
              Отмена
            </Button>
            <Button
              type="button"
              onClick={handleEdit}
              disabled={isEditing || !editName.trim() || editName === editItem?.label}
            >
              {isEditing ? "Сохранение..." : "Сохранить"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Диалог подтверждения удаления */}
      <AlertDialog open={!!deleteConfirm} onOpenChange={(open) => !open && setDeleteConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить контрагента?</AlertDialogTitle>
            <AlertDialogDescription>
              Вы уверены, что хотите удалить "{deleteConfirm?.label}"? Это действие нельзя отменить.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Отмена</AlertDialogCancel>
            <Button
              onClick={handleDelete}
              disabled={isDeleting}
              variant="destructive"
            >
              {isDeleting ? "Удаление..." : "Удалить"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Кнопка добавления (+) */}
      {onAddNew && (
        <Dialog
          open={isAddOpen}
          onOpenChange={(open) => {
            setIsAddOpen(open);
            if (open) {
              const isKnown = options.some((option) => option.value === value || option.label === value);
              if (value && !isKnown) setNewName(value);
              if (suggestedInn) setNewInn(suggestedInn);
            }
          }}
        >
          <DialogTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="shrink-0"
              disabled={disabled}
              aria-label="Добавить контрагента"
              title="Добавить контрагента"
            >
              <Plus className="h-4 w-4" />
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-[425px]">
            <DialogHeader>
              <DialogTitle>Добавить контрагента</DialogTitle>
              <DialogDescription>
                Создайте нового контрагента для быстрого выбора
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-4">
              <div className="grid gap-2">
                <Label htmlFor="contractor-name">Название *</Label>
                <Input
                  id="contractor-name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Название контрагента"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddNew();
                    }
                  }}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="contractor-inn">ИНН</Label>
                <Input
                  id="contractor-inn"
                  value={newInn}
                  onChange={(e) => setNewInn(e.target.value.replace(/\D/g, "").slice(0, 12))}
                  placeholder="10 или 12 цифр"
                  inputMode="numeric"
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="contractor-phone">Телефон *</Label>
                <Input
                  id="contractor-phone"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="+7 (___) ___-__-__"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddNew();
                    }
                  }}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="contractor-nomenclature">Номенклатура *</Label>
                <Input
                  id="contractor-nomenclature"
                  value={newNomenclature}
                  onChange={(e) => setNewNomenclature(e.target.value)}
                  placeholder="Например: металлопрокат, фильтры, ГСМ"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddNew();
                    }
                  }}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setIsAddOpen(false);
                  setNewName("");
                  setNewPhone("");
                  setNewNomenclature("");
                  setNewInn("");
                }}
              >
                Отмена
              </Button>
              <Button
                type="button"
                onClick={handleAddNew}
                disabled={isAdding || !newName.trim() || !newPhone.trim() || !newNomenclature.trim()}
              >
                {isAdding ? "Добавление..." : "Добавить"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
});
