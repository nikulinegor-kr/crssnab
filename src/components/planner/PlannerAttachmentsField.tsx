import { useEffect, useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Camera, Paperclip, X, FileText, Image as ImageIcon, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useCurrentOrganization } from "@/hooks/useCurrentOrganization";
import type { PlannerAttachment } from "@/hooks/usePlannerTasks";
import { removePlannerAttachment } from "@/lib/plannerAttachments";

interface Props {
  value: PlannerAttachment[];
  onChange: (next: PlannerAttachment[]) => void;
}

const BUCKET = "planner-attachments";
const SHORT_LINK_SECONDS = 300;

export function PlannerAttachmentsField({ value, onChange }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const camRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  const { currentOrgId } = useCurrentOrganization();

  const upload = async (files: FileList | null) => {
    if (!files || !files.length || !currentOrgId) return;
    setBusy(true);
    try {
      const next: PlannerAttachment[] = [...value];
      for (const f of Array.from(files)) {
        const path = `${currentOrgId}/${crypto.randomUUID()}-${f.name}`;
        const { error } = await supabase.storage.from(BUCKET).upload(path, f, {
          contentType: f.type || undefined,
        });
        if (error) throw error;
        // Долгая ссылка не сохраняется: файл открывается по короткой ссылке, выданной в момент просмотра.
        next.push({
          name: f.name,
          path,
          url: "",
          size: f.size,
          mime: f.type,
        });
      }
      onChange(next);
    } catch (e: any) {
      toast({ title: "Ошибка загрузки", description: e.message, variant: "destructive" });
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
      if (camRef.current) camRef.current.value = "";
    }
  };

  // Короткие ссылки для просмотра: выдаются только действующему участнику и быстро истекают.
  const [links, setLinks] = useState<Record<string, string>>({});
  const paths = value.map((a) => a.path).filter(Boolean).join("|");
  useEffect(() => {
    let cancelled = false;
    const wanted = paths ? paths.split("|") : [];
    if (!wanted.length) return;
    supabase.storage.from(BUCKET).createSignedUrls(wanted, SHORT_LINK_SECONDS).then(({ data }) => {
      if (cancelled || !data) return;
      const next: Record<string, string> = {};
      for (const row of data) if (row.path && row.signedUrl) next[row.path] = row.signedUrl;
      setLinks(next);
    });
    return () => { cancelled = true; };
  }, [paths]);

  const open = async (att: PlannerAttachment) => {
    let target = att.url;
    if (att.path) {
      const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(att.path, SHORT_LINK_SECONDS);
      if (error || !data?.signedUrl) {
        toast({ title: "Не удалось открыть файл", variant: "destructive" });
        return;
      }
      target = data.signedUrl;
    }
    if (!/^https?:\/\//i.test(target)) {
      toast({ title: "Не удалось открыть файл", variant: "destructive" });
      return;
    }
    window.open(target, "_blank", "noopener,noreferrer");
  };

  const remove = async (att: PlannerAttachment) => {
    if (att.path) await supabase.storage.from(BUCKET).remove([att.path]);
    onChange(removePlannerAttachment(value, att));
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()} disabled={busy}>
          {busy ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <Paperclip className="h-3.5 w-3.5 mr-1" />}
          Файл
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => camRef.current?.click()} disabled={busy}>
          <Camera className="h-3.5 w-3.5 mr-1" /> Фото
        </Button>
        <input ref={fileRef} type="file" multiple className="hidden" onChange={(e) => upload(e.target.files)} />
        <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => upload(e.target.files)} />
      </div>

      {value.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {value.map((a, i) => {
            const isImg = a.mime?.startsWith("image/") || /\.(jpe?g|png|webp|gif|heic)$/i.test(a.name);
            return (
              <div key={i} className="relative rounded-md border border-border/50 overflow-hidden bg-muted/20 group">
                {isImg && ((a.path && links[a.path]) || (!a.path && a.url)) ? (
                  <button type="button" onClick={() => open(a)} className="block w-full" aria-label={`Открыть ${a.name}`}>
                    <img src={a.path ? links[a.path] : a.url} alt={a.name} className="w-full h-24 object-cover" />
                  </button>
                ) : (
                  <button type="button" onClick={() => open(a)} className="flex w-full items-center gap-2 p-2 text-left text-xs h-24">
                    <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <span className="truncate">{a.name}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => remove(a)}
                  className="absolute top-1 right-1 h-6 w-6 rounded-full bg-background/90 border border-border opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
