import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { adminClient, authenticateUser, downloadAsUser, hasOrgRight, parseProjectStorageUrl } from "../_shared/callerAuth.ts";
// esm.sh не объявляет default-экспорт в типах JSZip, поэтому читаем пространство имён
import * as JSZipNS from "https://esm.sh/jszip@3.10.1";
const JSZip: any = (JSZipNS as any).default ?? JSZipNS;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const caller = await authenticateUser(req);
    if (!caller) {
      return new Response(JSON.stringify({ error: "Требуется вход" }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const { level, id, organizationId } = await req.json();
    if (!(await hasOrgRight(adminClient(), "user_has_org_access", caller.userId, organizationId))) {
      return new Response(JSON.stringify({ error: "Нет доступа к организации" }), {
        status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    // Все чтения — с токеном пользователя (RLS). Файлы берутся только из хранилища
    // ведомостей проекта; адреса из записей на внешние узлы не загружаются.
    const supabase = caller.client;
    const fetchStatementFile = async (fileUrl: unknown): Promise<ArrayBuffer | null> => {
      const ref = parseProjectStorageUrl(fileUrl);
      if (!ref || ref.bucket !== "material-statements") return null;
      return await downloadAsUser(caller, ref, 50 * 1024 * 1024);
    };
    // level: 'folder' | 'section' | 'object'

    const zip = new JSZip();
    let archiveName = "archive";

    if (level === "folder") {
      // Download all files in a folder
      const { data: folder } = await supabase
        .from("material_folders").select("name").eq("id", id).single();
      archiveName = folder?.name || "folder";

      const { data: files } = await supabase
        .from("material_statements").select("file_name, file_url")
        .eq("folder_id", id).eq("organization_id", organizationId);

      for (const file of files || []) {
        try {
          const buf = await fetchStatementFile(file.file_url);
          if (buf) zip.file(file.file_name, buf);
        } catch { /* skip failed downloads */ }
      }
    } else if (level === "section") {
      // Download all files in a section with folder structure
      const { data: section } = await supabase
        .from("material_sections").select("name").eq("id", id).single();
      archiveName = section?.name || "section";

      const { data: folders } = await supabase
        .from("material_folders").select("id, name")
        .eq("section_id", id).eq("organization_id", organizationId)
        .order("sort_order");

      for (const folder of folders || []) {
        const { data: files } = await supabase
          .from("material_statements").select("file_name, file_url")
          .eq("folder_id", folder.id).eq("organization_id", organizationId);

        const folderZip = zip.folder(folder.name)!;
        for (const file of files || []) {
          try {
            const buf = await fetchStatementFile(file.file_url);
            if (buf) folderZip.file(file.file_name, buf);
          } catch { /* skip */ }
        }
      }
    } else if (level === "object") {
      // Download all sections with their folders
      const { data: obj } = await supabase
        .from("material_objects").select("name").eq("id", id).single();
      archiveName = obj?.name || "object";

      const { data: sections } = await supabase
        .from("material_sections").select("id, name")
        .eq("object_id", id).eq("organization_id", organizationId)
        .order("sort_order");

      for (const section of sections || []) {
        const sectionZip = zip.folder(section.name)!;
        const { data: folders } = await supabase
          .from("material_folders").select("id, name")
          .eq("section_id", section.id).eq("organization_id", organizationId)
          .order("sort_order");

        for (const folder of folders || []) {
          const folderZip = sectionZip.folder(folder.name)!;
          const { data: files } = await supabase
            .from("material_statements").select("file_name, file_url")
            .eq("folder_id", folder.id).eq("organization_id", organizationId);

          for (const file of files || []) {
            try {
              const buf = await fetchStatementFile(file.file_url);
              if (buf) folderZip.file(file.file_name, buf);
            } catch { /* skip */ }
          }
        }
      }
    }

    const zipBlob = await zip.generateAsync({ type: "uint8array" });

    return new Response(zipBlob, {
      headers: {
        ...corsHeaders,
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${encodeURIComponent(archiveName)}.zip"`,
      },
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
