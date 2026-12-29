import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { Upload, FileSpreadsheet, CheckCircle, Trash2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { useCurrentOrganization } from "@/hooks/useCurrentOrganization";

const ImportData = () => {
  const navigate = useNavigate();
  const [spreadsheetId, setSpreadsheetId] = useState("");
  const [sheetRange, setSheetRange] = useState("Лист1!A:K");
  const [importing, setImporting] = useState(false);
  const [imported, setImported] = useState<{ [key: string]: boolean }>({});
  const [clearing, setClearing] = useState(false);
  const { toast } = useToast();
  const { currentOrgId } = useCurrentOrganization();
  const [approvedSheets, setApprovedSheets] = useState<{ spreadsheet_id: string; title: string }[]>([]);
  const [sheetsLoaded, setSheetsLoaded] = useState(false);

  // Источник импорта выбирается только из таблиц, утверждённых для организации на сервере.
  useEffect(() => {
    let cancelled = false;
    setSheetsLoaded(false);
    setSpreadsheetId("");
    if (!currentOrgId) return;
    supabase
      .from("organization_import_sheets")
      .select("spreadsheet_id, title")
      .eq("organization_id", currentOrgId)
      .order("created_at")
      .then(({ data }) => {
        if (cancelled) return;
        const rows = data ?? [];
        setApprovedSheets(rows);
        setSpreadsheetId(rows[0]?.spreadsheet_id ?? "");
        setSheetsLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [currentOrgId]);

  const years = ["2019", "2020", "2021", "2022", "2023", "2024", "2025"];

  const handleClearAllRequests = async () => {
    if (!currentOrgId) {
      toast({
        title: "Ошибка",
        description: "Организация не найдена",
        variant: "destructive",
      });
      return;
    }

    setClearing(true);
    try {
      const { error } = await supabase
        .from("requests")
        .delete()
        .eq("organization_id", currentOrgId);

      if (error) throw error;

      toast({
        title: "Успешно",
        description: "Все заявки успешно удалены",
      });
      
      setImported({});
    } catch (err: any) {
      toast({
        title: "Ошибка",
        description: err.message || "Произошла ошибка при удалении",
        variant: "destructive",
      });
    } finally {
      setClearing(false);
    }
  };

  const handleImportFromSheets = async (year: string) => {
    if (!spreadsheetId) {
      toast({
        title: "Ошибка",
        description: "Для организации нет утверждённой таблицы Google Sheets",
        variant: "destructive",
      });
      return;
    }

    setImporting(true);
    try {
      const { data, error } = await supabase.functions.invoke('import-sheets-data', {
        body: {
          spreadsheetId,
          range: sheetRange,
          year,
        },
      });

      if (error) {
        // Сервер объясняет отказ в теле ответа; показываем его вместо общего текста.
        const body = await (error as { context?: Response }).context?.json?.().catch(() => null);
        throw new Error(body?.error || error.message);
      }

      if (data.success) {
        toast({
          title: "Успешно",
          description: data.message,
        });
        setImported({ ...imported, [year]: true });
        
        // Redirect to requests page after successful import
        setTimeout(() => {
          navigate("/requests");
        }, 1500);
      } else {
        toast({
          title: "Нет данных",
          description: data.message,
        });
      }
    } catch (err: any) {
      toast({
        title: "Ошибка",
        description: err.message || "Произошла ошибка при импорте",
        variant: "destructive",
      });
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="w-full p-4 md:p-6 space-y-6">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center gap-2">
          <FileSpreadsheet className="h-7 w-7 text-primary" />
          <h1 className="text-2xl md:text-3xl font-bold">Импорт данных</h1>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between">
              <span>Настройки Google Sheets</span>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="destructive" size="sm" disabled={clearing}>
                    <Trash2 className="h-4 w-4 mr-2" />
                    Очистить все заявки
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Вы уверены?</AlertDialogTitle>
                    <AlertDialogDescription>
                      Это действие удалит все заявки вашей организации из базы данных. 
                      Это действие необратимо.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Отмена</AlertDialogCancel>
                    <AlertDialogAction onClick={handleClearAllRequests} className="bg-destructive hover:bg-destructive/90">
                      Удалить всё
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <label htmlFor="import-sheet" className="text-sm font-medium">Таблица Google Sheets</label>
              <select
                id="import-sheet"
                value={spreadsheetId}
                onChange={(e) => setSpreadsheetId(e.target.value)}
                disabled={approvedSheets.length === 0}
                className="mt-1 flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm disabled:opacity-60"
              >
                {approvedSheets.length === 0 && (
                  <option value="">{sheetsLoaded ? "Нет утверждённых таблиц" : "Загрузка…"}</option>
                )}
                {approvedSheets.map((sheet) => (
                  <option key={sheet.spreadsheet_id} value={sheet.spreadsheet_id}>
                    {sheet.title || sheet.spreadsheet_id}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground mt-1">
                Импорт возможен только из таблиц, утверждённых для организации. Новую таблицу подключает владелец системы.
              </p>
            </div>
            <div>
              <label className="text-sm font-medium">Диапазон</label>
              <Input
                placeholder="Лист1!A:K"
                value={sheetRange}
                onChange={(e) => setSheetRange(e.target.value)}
                className="mt-1"
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Импорт по годам</CardTitle>
          </CardHeader>
          <CardContent>
            <Tabs defaultValue="2019" className="w-full">
              <TabsList className="grid w-full grid-cols-7">
                {years.map((year) => (
                  <TabsTrigger key={year} value={year}>
                    {year}
                  </TabsTrigger>
                ))}
              </TabsList>
              {years.map((year) => (
                <TabsContent key={year} value={year} className="space-y-4">
                  <p className="text-sm text-muted-foreground">
                    Импортируйте данные за {year} год из Google Sheets
                  </p>
                  <Button
                    onClick={() => handleImportFromSheets(year)}
                    disabled={importing || !spreadsheetId}
                    className="w-full"
                  >
                    {importing ? (
                      "Импорт..."
                    ) : imported[year] ? (
                      <>
                        <CheckCircle className="mr-2 h-4 w-4" />
                        Импортировано
                      </>
                    ) : (
                      <>
                        <Upload className="mr-2 h-4 w-4" />
                        Импортировать {year}
                      </>
                    )}
                  </Button>
                </TabsContent>
              ))}
            </Tabs>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Инструкции</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <p>1. Скопируйте ID вашей таблицы Google Sheets из URL</p>
            <p>2. Вставьте ID в поле выше</p>
            <p>3. Укажите диапазон ячеек (по умолчанию Лист1!A:K)</p>
            <p>4. Выберите год и нажмите "Импортировать"</p>
            <p className="text-sm text-muted-foreground mt-4">
              Примечание: Убедитесь, что сервисный аккаунт имеет доступ к таблице
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default ImportData;
