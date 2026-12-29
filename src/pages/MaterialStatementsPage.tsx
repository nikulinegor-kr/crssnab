import { reviewMaterialStatement } from "@/lib/materialStatementReview";
import { WorkspaceTableDensity, useWorkspaceTableDensity } from "@/components/workspace/WorkspaceTableDensity";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, ArchiveRestore, ChevronDown, ChevronRight, Download, FileText, FolderOpen, MoreHorizontal, Package, Plus, ShoppingCart, Trash2, Upload } from "lucide-react";
import { WorkspaceFilters } from "@/components/workspace/WorkspaceFilters";
import { WorkspaceEmpty, WorkspaceLoadError } from "@/components/workspace/WorkspacePanel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { useCurrentOrganization } from "@/hooks/useCurrentOrganization";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { saveStatementFile, statementPath } from "@/lib/materialFile";

type Project = { id: string; name: string; year: number; archived_at: string | null };
type Statement = { id: string; file_name: string; file_url: string; is_recognized: boolean };
type Row = {
  id: string; statement_id: string; name: string; quantity: number | null; unit: string | null;
  standard: string | null; type_mark: string | null; notes: string | null; item_type: string | null;
  procurement_request_id: string | null;
};
type NamedOption = { id: string; name: string };
const bucket = "material-statements";
const groups = { material: "Материалы", work: "Работы", customer_supply: "Поставка заказчика" };
const day = () => new Date().toLocaleDateString("sv-SE");
const mimeByExtension: Record<string, string> = {
  pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp",
};

async function readPages<T>(query: (from: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const rows: T[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await query(from);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < 500) return rows;
  }
}

function proposedTitle(rows: Row[], project: string) {
  if (rows.length === 1) return rows[0].name.slice(0, 500);
  const firstWords = rows.map(row => row.name.trim().split(/\s+/)[0]);
  const common = firstWords.every(word => word.toLowerCase() === firstWords[0].toLowerCase());
  return (common ? `Закупка для объекта «${project}» — ${firstWords[0]}` : `Закупка материалов для объекта «${project}»`).slice(0, 500);
}

export default function MaterialStatementsPage() {
  const { currentOrgId } = useCurrentOrganization();
  return <MaterialsWorkspace key={currentOrgId} org={currentOrgId} />;
}

function MaterialsWorkspace({ org }: { org: string | null | undefined }) {
  const client = useQueryClient();
  const { toast } = useToast();
  const fileInput = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);
  const tableDensity = useWorkspaceTableDensity();
  const [objectId, setObjectId] = useState("");
  const [showArchive, setShowArchive] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [archiveObject, setArchiveObject] = useState<Project | null>(null);
  const [removeObject, setRemoveObject] = useState<Project | null>(null);
  const [showUnlinked, setShowUnlinked] = useState(false);
  const [reviewFile, setReviewFile] = useState<string | null>(null);
  const [view, setView] = useState<"rows" | "files">("rows");
  const [group, setGroup] = useState<keyof typeof groups>("material");
  const [search, setSearch] = useState("");
  const [fileFilter, setFileFilter] = useState("");
  const [recognitionFailures, setRecognitionFailures] = useState<Set<string>>(new Set());
  const [selectedOnly, setSelectedOnly] = useState(false);
  const [rememberObject, setRememberObject] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [objectDialog, setObjectDialog] = useState(false);
  const [objectName, setObjectName] = useState("");
  const [editing, setEditing] = useState<Row | null>(null);
  const [purchase, setPurchase] = useState(false);
  const [draft, setDraft] = useState({ title: "", object: "", applicant: "", executor: "", priority: "Планово", reason: "" });
  const [busy, setBusy] = useState("");
  const projects = useQuery({
    queryKey: ["material-workspace-projects", org], enabled: !!org,
    queryFn: () => readPages<Project>(from => supabase.from("material_objects")
      .select("id,name,year,archived_at").eq("organization_id", org!).order("year", { ascending: false }).order("name").order("id").range(from, from + 499) as any),
  });
  const visibleProjects = (projects.data ?? []).filter(item => Boolean(item.archived_at) === showArchive);
  const project = visibleProjects.find(item => item.id === objectId) ?? visibleProjects[0];
  const statements = useQuery({
    queryKey: ["material-workspace-files", org, project?.id], enabled: !!project && !!org,
    queryFn: () => readPages<Statement>(from => supabase.from("material_statements" as any)
      .select("id,file_name,file_url,is_recognized").eq("organization_id", org!).eq("object_id", project!.id)
      .order("created_at", { ascending: false }).order("id").range(from, from + 499) as any),
  });
  const unlinked = useQuery({
    queryKey: ["material-workspace-unlinked", org],
    enabled: Boolean(org && showUnlinked),
    queryFn: () => readPages<Statement>(from => supabase.from("material_statements")
      .select("id,file_name,file_url,is_recognized").eq("organization_id", org!).is("object_id", null)
      .order("created_at", { ascending: false }).order("id").range(from, from + 499)),
  });
  const positions = useQuery({
    queryKey: ["material-workspace-rows", org, project?.id], enabled: !!project && !!org,
    queryFn: () => readPages<Row>(from => supabase.from("material_statement_items" as any)
      .select("*,material_statements!material_statement_items_statement_id_fkey!inner(object_id)").eq("organization_id", org!)
      .eq("material_statements.object_id", project!.id).order("statement_id").order("row_number").order("id").range(from, from + 499) as any),
  });
  const links = [...new Set((positions.data ?? []).flatMap(row => row.procurement_request_id ? [row.procurement_request_id] : []))];
  const statuses = useQuery({
    queryKey: ["material-workspace-statuses", org, links], enabled: !!org && links.length > 0,
    refetchInterval: 10_000,
    queryFn: async () => {
      const result = new Map<string, { status: string; description: string }>();
      for (let i = 0; i < links.length; i += 100) {
        const { data, error } = await supabase.from("requests").select("id,status,description")
          .eq("organization_id", org!).in("id", links.slice(i, i + 100));
        if (error) throw error;
        for (const row of data) result.set(row.id, row);
      }
      return result;
    },
  });
  const requestObjects = useQuery({
    queryKey: ["material-workspace-request-objects", org], enabled: !!org && purchase,
    queryFn: () => readPages<NamedOption>(from => supabase.from("request_objects").select("id,name")
      .eq("organization_id", org!).order("name").order("id").range(from, from + 499)),
  });

  const participants = useQuery({
    queryKey: ["request-participants", org], enabled: !!org && purchase,
    queryFn: async () => {
      const { data, error } = await supabase.from("request_participants").select("*")
        .eq("organization_id", org!).eq("is_active", true).order("name");
      if (error) throw error;
      return data;
    },
  });
  const applicants = participants.data?.filter(person => person.participant_type === "applicant") ?? [];
  const executors = participants.data?.filter(person => person.participant_type === "executor") ?? [];
  const applicant = applicants.find(person => person.id === draft.applicant);
  const executor = executors.find(person => person.id === draft.executor);
  const requestObject = requestObjects.data?.find(object => object.id === draft.object);

  const objectLinkKey = org && project ? `crss:material-purchase-object:${org}:${project.id}` : null;
  useEffect(() => {
    if (!purchase || !project || !requestObjects.data) return;
    const name = project.name.trim().toLocaleLowerCase("ru");
    const matches = requestObjects.data.filter(object => object.name.trim().toLocaleLowerCase("ru") === name);
    let previousObject: string | null = null;
    try {
      if (objectLinkKey) previousObject = localStorage.getItem(objectLinkKey);
    } catch {
      // Browser storage may be disabled.
    }
    const matchedObject = requestObjects.data.find(object => object.id === previousObject)
      ?? (matches.length === 1 ? matches[0] : undefined);
    if (matchedObject) {
      setDraft(previous => previous.object ? previous : { ...previous, object: matchedObject.id });
    }
  }, [purchase, project, requestObjects.data, objectLinkKey]);

  const rows = positions.data ?? [];
  const reviewedFile = statements.data?.find(file => file.id === reviewFile);
  const materialReview = reviewedFile ? reviewMaterialStatement(rows.filter(row => row.statement_id === reviewedFile.id)) : null;
  const chosen = rows.filter(row => selected.has(row.id) && (!row.item_type || row.item_type === "material"));
  const availableForPurchase = chosen.filter(row => !row.procurement_request_id);
  const alreadyInPurchase = chosen.length - availableForPurchase.length;
  const shown = selectedOnly ? chosen : rows.filter(row => (row.item_type || "material") === group
    && (!fileFilter || row.statement_id === fileFilter)
    && [row.name, row.standard, row.type_mark, row.notes].some(value => value?.toLowerCase().includes(search.trim().toLowerCase())));
  const shownIds = new Set(shown.map(row => row.id));
  const hiddenChosenCount = chosen.filter(row => !shownIds.has(row.id)).length;
  const reportError = (error: unknown) => toast({
    title: "Не удалось выполнить действие",
    description: (error as { message?: string })?.message || "Попробуйте ещё раз.",
    variant: "destructive",
  });
  const run = async (label: string, work: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(label);
    try { await work(); } catch (error) { reportError(error); }
    finally { busyRef.current = false; setBusy(""); }
  };
  const refresh = async () => {
    await Promise.all(["files", "rows", "statuses"].map(key => client.invalidateQueries({ queryKey: [`material-workspace-${key}`, org] })));
  };

  async function recognize(statement: Statement, original?: File) {
    const path = statementPath(supabase, statement.file_url, org!, project!.id);
    const extension = statement.file_name.split(".").pop()?.toLowerCase() || "";
    let extracted: Array<Partial<Row>>;
    if (["xls", "xlsx"].includes(extension)) {
      let source: Blob | undefined = original;
      if (!source) {
        const { data, error } = await supabase.storage.from(bucket).download(path);
        if (error) throw error;
        source = data;
      }
      const { parseMaterialsWorkbook } = await import("@/lib/parseMaterialsExcel");
      extracted = parseMaterialsWorkbook(new Uint8Array(await source.arrayBuffer()), true);
    } else {
      const { data, error } = await supabase.functions.invoke("extract-material-statement", {
        body: { statementId: statement.id, path, mime: mimeByExtension[extension] },
      });
      if (error) {
        const body = await error.context?.json?.().catch(() => null);
        throw new Error(body?.error || error.message);
      }
      extracted = data.rows;
    }
    const entries = extracted.filter(row => typeof row.name === "string" && row.name.trim()).map((row, i) => ({
      statement_id: statement.id, organization_id: org, row_number: i + 1, name: row.name!.trim(),
      standard: row.standard ?? null, type_mark: row.type_mark ?? null, notes: row.notes ?? null, unit: row.unit ?? null,
      quantity: Number.isFinite(row.quantity) ? row.quantity : null,
      item_type: row.item_type && Object.prototype.hasOwnProperty.call(groups, row.item_type) ? row.item_type : "material",
    }));
    if (!entries.length) throw new Error("В файле не найдено позиций");
    const { error } = await supabase.rpc("save_material_statement_rows" as any, {
      p_statement: statement.id, p_organization: org, p_rows: entries,
    });
    if (error) throw error;
  }

  async function recognizeSavedFile(file: Statement, original?: File) {
    try {
      await recognize(file, original);
      setRecognitionFailures(previous => {
        const next = new Set(previous);
        next.delete(file.id);
        return next;
      });
    } catch {
      setRecognitionFailures(previous => new Set(previous).add(file.id));
      toast({ title: "Файл сохранён. Не удалось распознать позиции", description: "Распознайте файл повторно.", variant: "destructive" });
    }
  }

  function upload(list: FileList | File[]) {
    if (!project || !org) return;
    const files = Array.from(list);
    void run("Загружаю и распознаю…", async () => {
      setView("files");
      for (const file of files) {
        const extension = file.name.split(".").pop()?.toLowerCase() || "";
        if (!mimeByExtension[extension] && !["xlsx", "xls"].includes(extension)) {
          reportError(new Error(`Выберите PDF, Excel или изображение ведомости. Файл «${file.name}» не поддерживается.`));
          continue;
        }
        if (file.size > 20 * 1024 * 1024) {
          reportError(new Error(`Файл «${file.name}» больше 20 МБ. Уменьшите размер и загрузите его снова.`));
          continue;
        }
        const path = `${org}/${project.year}/${project.id}/${crypto.randomUUID()}.${extension}`;
        try {
          const { error: uploadError } = await supabase.storage.from(bucket).upload(path, file);
          if (uploadError) throw uploadError;
          const { data, error } = await supabase.from("material_statements" as any).insert({
            organization_id: org, object_id: project.id, year: project.year, file_name: file.name,
            file_url: supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl,
            file_type: ["xlsx", "xls"].includes(extension) ? "xlsx" : extension === "pdf" ? "pdf" : "image",
          }).select("id,file_name,file_url,is_recognized").single();
          if (error) { await supabase.storage.from(bucket).remove([path]); throw error; }
          await refresh();
          await recognizeSavedFile(data as unknown as Statement, file);
        } catch { toast({ title: "Не удалось загрузить файл", description: `Загрузите файл «${file.name}» повторно.`, variant: "destructive" }); }
        finally { await refresh(); }
      }
    });
  }

  const exportSelection = (exportRows: Row[]) => run("Готовлю Excel…", async () => {
    const XLSX = await import("xlsx");
    const { saveImageFile } = await import("@/lib/saveImage");
    const fileRows = exportRows.map(row => ({
      Материал: row.name, "ГОСТ / ТУ": row.standard ?? "", Марка: row.type_mark ?? "",
      Количество: row.quantity, "Ед. изм.": row.unit ?? "", Примечания: row.notes ?? "",
    }));
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(fileRows), "Список ТМЦ");
    await saveImageFile(new File([XLSX.write(book, { type: "array", bookType: "xlsx" })],
      `Список ТМЦ — ${project?.name.replace(/[\\/:*?"<>|]/g, "-")}.xlsx`,
      { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), "Список ТМЦ");
  });

  const savePosition = (row: Row) => run("Сохраняю позицию…", async () => {
    const { error } = await supabase.from("material_statement_items" as any).update({
      name: row.name.trim(), standard: row.standard, type_mark: row.type_mark,
      quantity: row.quantity, unit: row.unit, notes: row.notes, item_type: row.item_type,
    }).eq("organization_id", org!).eq("id", row.id).is("procurement_request_id", null).select("id").single();
    if (error) throw error;
    setEditing(null);
    await refresh();
  });

  const createPurchase = () => run("Создаю заявку…", async () => {
    if (!org || !project || !requestObject || !applicant || !executor || !availableForPurchase.length) {
      throw new Error("Выберите объект, заявителя и исполнителя из справочников.");
    }
    const { error } = await supabase.rpc("create_material_purchase", {
      p_organization: org, p_object: project.id, p_request_object: requestObject.id,
      p_items: availableForPurchase.map(row => row.id), p_title: draft.title, p_applicant: applicant.name,
      p_executor: executor.name, p_priority: draft.priority, p_reason: draft.reason, p_date: day(),
    });
    if (error?.message.includes("Для дробных количеств нужно обновить тип количества")) {
      throw new Error("Заявка не создана. Для дробных количеств нужно применить обновление базы CRM. Сообщите администратору.");
    }
    if (error) throw error;
    if (rememberObject && objectLinkKey) {
      try {
        localStorage.setItem(objectLinkKey, draft.object);
      } catch {
        toast({ title: "Выбор объекта не сохранён для следующих заявок" });
      }
    }
    setPurchase(false);
    await Promise.all([refresh(), client.invalidateQueries({ queryKey: ["requests"] })]);
    toast({ title: "Создана заявка на закупку" });
  });

  const createObject = () => run("Создаю объект…", async () => {
    const { data, error } = await supabase.from("material_objects")
      .insert({ name: objectName.trim(), organization_id: org!, year: new Date().getFullYear() }).select("id").single();
    if (error) throw error;
    await client.invalidateQueries({ queryKey: ["material-workspace-projects", org] });
    setShowArchive(false);
    selectObject(data.id);
    setObjectDialog(false);
    setObjectName("");
  });
  const setProjectArchived = (target: Project) => run(target.archived_at ? "Восстанавливаю объект…" : "Перемещаю в архив…", async () => {
    if (!org) return;
    const { data, error } = await supabase.from("material_objects")
      .update({ archived_at: target.archived_at ? null : new Date().toISOString() })
      .eq("organization_id", org).eq("id", target.id).select("id,archived_at").single();
    if (error) throw error;
    client.setQueryData<Project[]>(["material-workspace-projects", org], current =>
      current?.map(item => item.id === data.id ? { ...item, archived_at: data.archived_at } : item));
    if (project?.id === target.id) selectObject("");
    setArchiveObject(null);
    await client.invalidateQueries({ queryKey: ["material-workspace-projects", org] });
    toast({ title: data.archived_at ? "Объект в архиве" : "Объект восстановлен" });
  });

  const deleteObject = (target: Project) => run("Удаляю объект…", async () => {
    if (!org) return;
    const { error } = await supabase.from("material_objects").delete()
      .eq("organization_id", org).eq("id", target.id).select("id").single();
    if (error) throw error;
    client.setQueryData<Project[]>(["material-workspace-projects", org], current => current?.filter(item => item.id !== target.id));
    if (project?.id === target.id) selectObject("");
    setRemoveObject(null);
    await Promise.all([refresh(), client.invalidateQueries({ queryKey: ["material-workspace-projects", org] })]);
    toast({ title: "Объект удалён" });
  });

  const selectObject = (id: string, nextView: typeof view = "rows") => {
    setCollapsed(false);
    setShowUnlinked(false);
    setSelectedOnly(false);
    setObjectId(id);
    setSelected(new Set());
    setFileFilter("");
    setSearch("");
    setView(nextView);
  };

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-[1800px] flex-col gap-4 pb-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold tracking-tight">Ведомости материалов</h1>
        <Button variant="outline" disabled={!org} onClick={() => setShowUnlinked(true)}>Файлы без объекта</Button>
      </div>
      <Dialog open={showUnlinked} onOpenChange={setShowUnlinked}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto">
          <DialogHeader><DialogTitle>Файлы без объекта</DialogTitle></DialogHeader>
          {unlinked.isLoading && <p role="status">Загружаю файлы…</p>}
          {unlinked.isError && <WorkspaceLoadError title="Не удалось загрузить файлы" onRetry={() => void unlinked.refetch()} />}
          {unlinked.isSuccess && !unlinked.data.length && <p className="text-sm">Файлов без объекта нет.</p>}
          <ul className="divide-y">
            {unlinked.data?.map(file => <li key={file.id} className="flex items-center gap-2 py-2">
              <span className="min-w-0 flex-1 break-words text-sm">{file.file_name}</span>
              <Button variant="outline" aria-label={`Скачать ${file.file_name}`}
                onClick={() => void saveStatementFile(supabase, file.file_url, org!, null, file.file_name).catch(reportError)}>
                <Download className="size-4" />Скачать
              </Button>
            </li>)}
          </ul>
        </DialogContent>
      </Dialog>
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[17rem_minmax(0,1fr)] xl:grid-cols-[19rem_minmax(0,1fr)]">
        <nav aria-label="Объекты ведомостей" className="min-w-0 rounded-xl border bg-card">
          <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
            <h2 className="text-sm font-semibold">Объекты</h2>
            <Button variant="ghost" size="icon" aria-label="Создать объект" title="Создать объект"
              disabled={!org || !!busy} onClick={() => setObjectDialog(true)}><Plus className="size-4" /></Button>
          </div>
          <div className="flex gap-1 px-2 pt-2" aria-label="Списки объектов" role="group">
            {["Активные", "Архив"].map((label, index) => (
              <Button key={label} size="sm" variant={showArchive === Boolean(index) ? "secondary" : "ghost"}
                aria-pressed={showArchive === Boolean(index)} disabled={!!busy}
                onClick={() => { setShowArchive(Boolean(index)); selectObject(""); }}>{label}</Button>
            ))}
          </div>
          {projects.isError && <WorkspaceLoadError title="Не удалось загрузить объекты" onRetry={() => void projects.refetch()} />}
          {projects.isLoading && <p className="p-3 text-sm" role="status">Загружаю объекты…</p>}
          <ul className="space-y-1 p-2">
            {visibleProjects.map(item => {
              const active = project?.id === item.id;
              const expanded = active && !collapsed;
              return <li key={item.id}>
                <div className={cn("flex min-w-0 items-center rounded-md", active && "bg-muted/60")}>
                  <button type="button" aria-expanded={expanded} disabled={!!busy}
                    onClick={() => active ? setCollapsed(value => !value) : selectObject(item.id)}
                    className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-muted">
                    {expanded ? <ChevronDown className="size-4 shrink-0" /> : <ChevronRight className="size-4 shrink-0" />}
                    <FolderOpen className="size-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 break-words">{item.name}<span className="ml-1 text-xs text-muted-foreground">{item.year}</span></span>
                  </button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="size-8 shrink-0" disabled={!!busy} aria-label={`Действия с объектом «${item.name}»`}><MoreHorizontal className="size-4" /></Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => { if (item.archived_at) void setProjectArchived(item); else setArchiveObject(item); }}>
                        {item.archived_at ? <ArchiveRestore className="mr-2 size-4" /> : <Archive className="mr-2 size-4" />}
                        {item.archived_at ? "Восстановить" : "Переместить в архив"}
                      </DropdownMenuItem>
                      <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setRemoveObject(item)}><Trash2 className="mr-2 size-4" />Удалить объект</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
                {expanded && <ul className="ml-5 mt-1 space-y-1 border-l pl-2">
                  {([{ key: "files", label: "Файлы", Icon: FileText }, { key: "rows", label: "Материалы", Icon: Package }] as const).map(({ key, label, Icon }) =>
                    <li key={key}><button type="button" aria-current={view === key ? "page" : undefined}
                      onClick={() => { setView(key); setFileFilter(""); }}
                      className={cn("flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm hover:bg-muted",
                        view === key && "bg-primary/10 font-medium text-primary")}><Icon className="size-4 shrink-0" />{label}</button></li>)}
                </ul>}
              </li>;
            })}
          </ul>
        </nav>
        <div className="min-w-0">
          {!project && !projects.isLoading && !projects.isError && <WorkspaceEmpty>
            <p>{showArchive ? "В архиве пока нет объектов." : "Объектов пока нет."}</p>
            {showArchive ? <Button variant="outline" onClick={() => { setShowArchive(false); selectObject(""); }}>К активным объектам</Button>
              : <Button disabled={!org || !!busy} onClick={() => setObjectDialog(true)}>Создать объект</Button>}
          </WorkspaceEmpty>}
          {project && (
        <section className="min-w-0 rounded-xl border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
            <div className="min-w-0">
              <h2 className="break-words text-base font-semibold">{project.name}</h2>
              <p className="text-sm text-muted-foreground">{view === "files" ? "Файлы" : "Материалы"}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!!busy && <span className="text-sm text-muted-foreground" role="status">{busy}</span>}
              {showArchive
                ? <Button size="sm" variant="outline" disabled={!!busy} onClick={() => void setProjectArchived(project)}><ArchiveRestore className="mr-2 size-4" />Восстановить</Button>
                : <Button size="sm" disabled={!!busy} onClick={() => fileInput.current?.click()}><Upload className="mr-2 size-4" />Загрузить файл</Button>}
            </div>
            <input ref={fileInput} type="file" hidden multiple accept=".xlsx,.xls,.pdf,.jpg,.jpeg,.png,.webp"
              onChange={e => { if (e.target.files) upload(e.target.files); e.target.value = ""; }} />
          </div>
          <Dialog open={!!reviewedFile} onOpenChange={open => { if (!open) setReviewFile(null); }}>
            <DialogContent className="max-h-[85dvh] overflow-y-auto">
              <DialogHeader><DialogTitle>Проверка ведомости</DialogTitle></DialogHeader>
              <p className="break-words text-sm">{reviewedFile?.file_name}</p>
              {materialReview && <>
                <p className="text-sm text-muted-foreground">Проверено позиций: {materialReview.count}. Проверка охватывает наименования, количество и единицы измерения.</p>
                {materialReview.issues.length ? <ul className="space-y-2 text-sm">
                  {materialReview.issues.map(issue => <li key={issue.index} className="rounded-md border p-2">
                    <p className="break-words font-medium">{issue.name || `Строка ${issue.index + 1}`}</p>
                    <p>{issue.messages.join(" ")}</p>
                  </li>)}
                </ul> : <p className="text-sm">Замечаний по этим полям нет.</p>}
              </>}
              <Button variant="outline" onClick={() => setReviewFile(null)}>Закрыть</Button>
            </DialogContent>
          </Dialog>
          {view === "files" ? (
            <div onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (!showArchive) upload(e.dataTransfer.files); }} className="divide-y" aria-label="Исходные файлы ведомостей">
              {statements.isError && <WorkspaceLoadError title="Не удалось загрузить файлы" onRetry={() => void statements.refetch()} />}
              {statements.isLoading && <p className="p-4" role="status">Загружаю файлы…</p>}
              {!statements.isLoading && !statements.isError && !statements.data?.length && <p className="p-5 text-sm text-muted-foreground">{showArchive ? "У объекта нет файлов." : "Загрузите PDF, Excel или фото ведомости."}</p>}
              {statements.data?.map(file => {
                const count = rows.filter(row => row.statement_id === file.id).length;
                return <div key={file.id} className="flex flex-wrap items-center gap-3 p-4">
                  <FileText className="size-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1 break-words text-sm">{file.file_name}<p className="text-muted-foreground">{positions.isLoading ? "Загружаем позиции…" : count ? `Распознано позиций: ${count}` : recognitionFailures.has(file.id) ? "Не удалось распознать позиции" : file.is_recognized ? "В файле не найдено позиций" : "Ведомость ещё не распознана"}</p></div>
                  {count > 0 ? <Button variant="ghost" onClick={() => { setFileFilter(file.id); setSearch(""); setGroup((rows.find(row => row.statement_id === file.id)?.item_type || "material") as keyof typeof groups); setView("rows"); }}>Позиции</Button>
                    : !showArchive && <Button variant="outline" disabled={!!busy} onClick={() => void run("Распознаю…", async () => { await recognizeSavedFile(file); await refresh(); })}>{recognitionFailures.has(file.id) ? "Распознать повторно" : "Распознать"}</Button>}
                  {count > 0 && !positions.isFetching && !positions.isError && <Button variant="outline" onClick={() => setReviewFile(file.id)}>Проверить ведомость</Button>}
                  <Button variant="ghost" aria-label={`Скачать ${file.file_name}`} onClick={() => void saveStatementFile(supabase, file.file_url, org!, project!.id, file.file_name).catch(reportError)}><Download className="size-4" /></Button>
                </div>;
              })}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2 p-3">
                <select aria-label="Тип позиции" className="min-w-0 max-w-full rounded-md border bg-background px-3 py-2 text-sm" value={group} onChange={e => setGroup(e.target.value as keyof typeof groups)}>
                  {Object.entries(groups).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
                <Input className="w-full sm:ml-auto sm:w-56" placeholder="Поиск по позициям" aria-label="Поиск по позициям" value={search} onChange={e => setSearch(e.target.value)} />
                <WorkspaceTableDensity {...tableDensity} />
                {selectedOnly && !chosen.length && <Button variant="outline" onClick={() => setSelectedOnly(false)}>Вернуться к фильтрам</Button>}
                {fileFilter && <Button variant="outline" onClick={() => setFileFilter("")}>Показать все файлы</Button>}
              </div>
              <WorkspaceFilters count={positions.isLoading || positions.isError ? undefined : shown.length}
                items={[
                  ...(search ? [{ label: `Поиск: ${search}`, clear: () => setSearch("") }] : []),
                  ...(fileFilter ? [{ label: `Файл: ${statements.data?.find(file => file.id === fileFilter)?.file_name ?? "Ведомость"}`, clear: () => setFileFilter("") }] : []),
                ]}
                onReset={() => { setSearch(""); setFileFilter(""); }} />
              {positions.isError && <WorkspaceLoadError title="Не удалось загрузить позиции" onRetry={() => void positions.refetch()} />}
              {positions.isLoading && <p role="status" className="p-4">Загружаю позиции…</p>}
              {!positions.isLoading && !positions.isError && !shown.length && <p className="p-5 text-sm text-muted-foreground">В этом списке пока нет позиций.</p>}
              {!!shown.length && <div role="region" aria-label="Прокрутка таблицы позиций" tabIndex={0} className="workspace-data max-w-full overflow-x-auto focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring" data-density={tableDensity.density}>
                <table aria-label="Позиции ведомости" className="workspace-density-table w-full min-w-[740px] border-collapse text-left text-sm">
                  <thead className="bg-muted/60 text-muted-foreground"><tr>
                    <th scope="col" className="p-3"><span className="sr-only">Выбрать</span></th>
                    {["Наименование", "ГОСТ / ТУ", "Количество", "Ед. изм.", "Примечания", "Этап закупки"].map(label => <th key={label} scope="col" className="p-3 font-medium">{label}</th>)}
                  </tr></thead>
                  <tbody>{shown.map(row => {
                    const link = row.procurement_request_id;
                    const request = link ? statuses.data?.get(link) : null;
                    return <tr key={row.id} className="border-t">
                      <td className="p-3">{!showArchive && (!row.item_type || row.item_type === "material") && <input type="checkbox" aria-label={`Выбрать ${row.name}`} checked={selected.has(row.id)}
                        onChange={e => { const checked = e.target.checked; setSelected(previous => {
                          const next = new Set(previous); if (checked) next.add(row.id); else next.delete(row.id); return next;
                        }); }} />}</td>
                      <td className="max-w-80 break-words p-3 font-medium">{link || showArchive ? row.name : <button type="button" className="text-left hover:underline" title="Редактировать позицию" onClick={() => setEditing(row)}>{row.name}</button>}{row.type_mark && <div className="text-xs font-normal text-muted-foreground">{row.type_mark}</div>}</td>
                      <td className="p-3">{row.standard || "—"}</td><td className="p-3 tabular-nums">{row.quantity?.toLocaleString("ru-RU", { maximumFractionDigits: 12 }) ?? "—"}</td>
                      <td className="p-3">{row.unit || "—"}</td><td className="max-w-56 break-words p-3">{row.notes || "—"}</td>
                      <td className="p-3">{link ? <Link className="font-medium text-primary hover:underline" to={`/requests/${link}`} title={request?.description}>{request?.status && request.status.trim() !== "Новая заявка" ? request.status : "Создана заявка на закупку"}</Link> : group === "material" ? "Не в закупке" : "—"}{link && <Button size="sm" variant="ghost" disabled={!!busy} aria-label="Скачать список ТМЦ по заявке" onClick={() => exportSelection(rows.filter(item => item.procurement_request_id === link))}><Download className="size-4" /></Button>}</td>
                    </tr>;
                  })}</tbody>
                </table>
              </div>}
              {!!chosen.length && <div className="flex flex-wrap items-center gap-2 border-t bg-muted/40 p-3">
                <span className="mr-auto text-sm font-medium">Выбрано позиций: {chosen.length}{alreadyInPurchase > 0 && `. Уже в заявках: ${alreadyInPurchase}`}{hiddenChosenCount > 0 && `. Скрыто фильтрами: ${hiddenChosenCount}`}</span>
                <Button variant="ghost" aria-pressed={selectedOnly} onClick={() => setSelectedOnly(value => !value)}>{selectedOnly ? "Вернуться к фильтрам" : "Показать выбранные"}</Button>
                <Button variant="ghost" onClick={() => { setSelected(new Set()); setSelectedOnly(false); }}>Снять выбор</Button>
                <Button variant="outline" disabled={!!busy} onClick={() => exportSelection(chosen)}><Download className="mr-2 size-4" />Скачать Excel</Button>
                <Button disabled={!!busy || !availableForPurchase.length} onClick={() => { setRememberObject(false); setDraft(previous => ({ ...previous, object: "", applicant: "", executor: "", title: proposedTitle(availableForPurchase, project.name) })); setPurchase(true); }}><ShoppingCart className="mr-2 size-4" />Создать заявку на закупку</Button>
              </div>}
            </>
          )}
        </section>
      )}
        </div>
      </div>
      <AlertDialog open={!!archiveObject} onOpenChange={open => { if (!open && !busy) setArchiveObject(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Переместить объект «{archiveObject?.name}» в архив?</AlertDialogTitle>
            <AlertDialogDescription>Объект исчезнет из активного списка. Его файлы и позиции останутся доступны в архиве.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={!!busy}>Отмена</AlertDialogCancel>
            <Button disabled={!!busy || !archiveObject} onClick={() => { if (archiveObject) void setProjectArchived(archiveObject); }}>
              {busy ? "Перемещаем…" : "Переместить в архив"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={!!removeObject} onOpenChange={open => { if (!open && !busy) setRemoveObject(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить объект «{removeObject?.name}»?</AlertDialogTitle>
            <AlertDialogDescription>
              Объект исчезнет из дерева. Его файлы и позиции потеряют привязку к объекту. Созданные заявки сохранятся.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={!!busy}>Отмена</AlertDialogCancel>
            <Button variant="destructive" disabled={!!busy || !removeObject} onClick={() => { if (removeObject) void deleteObject(removeObject); }}>
              {busy ? "Удаляю…" : "Удалить объект"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog open={objectDialog} onOpenChange={setObjectDialog}>
        <DialogContent><DialogHeader><DialogTitle>Новый объект ведомостей</DialogTitle></DialogHeader>
          <form className="grid gap-3" onSubmit={e => { e.preventDefault(); void createObject(); }}>
            <label className="grid gap-1 text-sm">Название<Input required maxLength={200} value={objectName} onChange={e => setObjectName(e.target.value)} /></label>
            <Button disabled={!!busy || !objectName.trim()} type="submit">Создать объект</Button>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={!!editing} onOpenChange={open => { if (!open && !busy) setEditing(null); }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>Редактировать позицию</DialogTitle></DialogHeader>
          {editing && <form className="grid gap-3" onSubmit={e => { e.preventDefault(); void savePosition(editing); }}>
            {(["name", "standard", "type_mark", "unit", "notes"] as const).map((key, index) => <label key={key} className="grid gap-1 text-sm">
              {["Наименование", "ГОСТ / ТУ", "Марка", "Ед. изм.", "Примечания"][index]}
              <Input required={key === "name"} value={editing[key] ?? ""} onChange={e => setEditing({ ...editing, [key]: e.target.value })} />
            </label>)}
            <label className="grid gap-1 text-sm">Количество<Input type="number" min="0" step="any" value={editing.quantity ?? ""} onChange={e => setEditing({ ...editing, quantity: e.target.value === "" ? null : e.target.valueAsNumber })} /></label>
            <label className="grid gap-1 text-sm">Тип позиции
              <select className="rounded-md border bg-background p-2" value={editing.item_type ?? "material"} onChange={e => setEditing({ ...editing, item_type: e.target.value })}>
                {Object.entries(groups).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <Button type="submit" disabled={!!busy || !editing.name.trim()}>Сохранить позицию</Button>
          </form>}
        </DialogContent>
      </Dialog>
      <Dialog open={purchase} onOpenChange={open => { if (!busy) setPurchase(open); }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>Заявка на закупку · {availableForPurchase.length} поз.</DialogTitle></DialogHeader>
          <form className="grid gap-3" onSubmit={e => { e.preventDefault(); void createPurchase(); }}>
            <p className="text-sm text-muted-foreground">Объект ведомости: {project?.name}</p>
            <div className="grid gap-1 text-sm">
              <label htmlFor="purchase-request-object">Объект заявки</label>
              <select id="purchase-request-object" required disabled={requestObjects.isPending || requestObjects.isError || !requestObjects.data?.length} className="min-h-10 rounded-lg border border-input bg-background px-3" value={draft.object} onChange={e => setDraft({ ...draft, object: e.target.value })}>
                <option value="">Выберите объект CRM</option>
                {requestObjects.data?.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={rememberObject} onChange={event => setRememberObject(event.target.checked)} />
              Запомнить связь в этом браузере
            </label>
            {alreadyInPurchase > 0 && <p className="text-sm text-muted-foreground">Уже в заявках: {alreadyInPurchase}. В новую заявку войдут только свободные позиции.</p>}
            <details open className="rounded-md border p-2 text-sm">
              <summary className="cursor-pointer">Состав заявки · {availableForPurchase.length}</summary>
              <ul className="mt-2 max-h-48 list-disc overflow-y-auto pl-5">
                {availableForPurchase.map(row => <li key={row.id}>{row.name} · {row.quantity ?? "—"} {row.unit}</li>)}
              </ul>
            </details>
            {requestObjects.isError && <p role="alert">Не удалось загрузить объекты заявок. <Button type="button" variant="link" onClick={() => void requestObjects.refetch()}>Повторить загрузку</Button></p>}
            <label className="grid gap-1 text-sm">Название заявки
              <Input required maxLength={500} value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} />
            </label>
            {([
              { field: "applicant", label: "Заявитель", placeholder: "Выберите заявителя", options: applicants },
              { field: "executor", label: "Исполнитель", placeholder: "Выберите исполнителя", options: executors },
            ] as const).map(({ field, label, placeholder, options }) => (
              <div key={field} className="grid gap-1 text-sm">
                <label htmlFor={`purchase-${field}`}>{label}</label>
                <select id={`purchase-${field}`} required disabled={participants.isPending || participants.isError || !options.length}
                  className="min-h-10 rounded-lg border border-input bg-background px-3"
                  value={draft[field]} onChange={e => setDraft({ ...draft, [field]: e.target.value })}>
                  <option value="">{participants.isPending ? "Загружаем список…" : placeholder}</option>
                  {options.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
                </select>
              </div>
            ))}
            {participants.isError && <p role="alert">Не удалось загрузить участников заявок. <Button type="button" variant="link" onClick={() => void participants.refetch()}>Повторить загрузку</Button></p>}
            {participants.isSuccess && (!applicants.length || !executors.length) && (
              <p role="status" className="text-sm text-muted-foreground">Добавьте {(!applicants.length && !executors.length) ? "заявителя и исполнителя" : !applicants.length ? "заявителя" : "исполнителя"} в справочник участников заявок.</p>
            )}
            <label className="grid gap-1 text-sm">Обоснование
              <Input required maxLength={2000} value={draft.reason} onChange={e => setDraft({ ...draft, reason: e.target.value })} />
            </label>
            <label className="grid gap-1 text-sm">Приоритет
              <select className="rounded-md border bg-background p-2" value={draft.priority} onChange={e => setDraft({ ...draft, priority: e.target.value })}>
                {["Планово", "Приоритетно", "Аварийно"].map(value => <option key={value}>{value}</option>)}
              </select>
            </label>
            {availableForPurchase.some(row => !(Number(row.quantity) > 0)) && <p role="alert" className="text-sm text-destructive">Укажите количество больше нуля для каждой выбранной позиции или снимите выбор с этих позиций.</p>}
            <Button type="submit" disabled={!!busy || !requestObject || !applicant || !executor || !availableForPurchase.length || availableForPurchase.some(row => !(Number(row.quantity) > 0))}>Создать заявку на закупку</Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
