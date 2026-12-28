import { documentAiResponse } from "../_shared/documentAiResponse.ts";
import { authorizeMaterialStatement, downloadMaterialPdf, materialErrorResponse, MaterialAccessError } from "../_shared/materialStatementAccess.ts";
import { materialUserClient } from "../_shared/materialStatementAuth.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const SECTION_PATTERNS: Array<{ pattern: RegExp; name: string }> = [
  { pattern: /\bЭОМ\b/i, name: "ЭОМ" },
  { pattern: /\bЭС\b/i, name: "ЭС" },
  { pattern: /\bОВ(?:иК)?\b/i, name: "ОВ" },
  { pattern: /\bВК\b/i, name: "ВК" },
  { pattern: /\bАР\b/i, name: "АР" },
  { pattern: /\bКЖ\b/i, name: "КЖ" },
  { pattern: /\bКМ\b/i, name: "КМ" },
  { pattern: /\bСС\b/i, name: "СС" },
  { pattern: /\bТМ\b/i, name: "ТМ" },
  { pattern: /\bПС\b/i, name: "ПС" },
  { pattern: /\bАК\b/i, name: "АК" },
  { pattern: /\bНВК\b/i, name: "НВК" },
  { pattern: /\bНТС\b/i, name: "НТС" },
  { pattern: /\bПОС\b/i, name: "ПОС" },
  { pattern: /\bОДИ\b/i, name: "ОДИ" },
  { pattern: /\bИОС\b/i, name: "ИОС" },
  { pattern: /\bАСУ(?:ТП)?\b/i, name: "АСУ" },
  { pattern: /\bСКС\b/i, name: "СКС" },
  { pattern: /\bГП\b/i, name: "ГП" },
  { pattern: /\bТХ\b/i, name: "ТХ" },
  { pattern: /раздел\s*(\d{1,3})/i, name: "Раздел $1" },
];

const DOC_TYPE_PATTERNS: Array<{ pattern: RegExp; type: string }> = [
  { pattern: /(?:коммерческ|КП|предложен)/i, type: "kp" },
  { pattern: /(?:смет|локальн|сводн.*смет)/i, type: "estimate" },
  { pattern: /(?:ведомост|спецификац|перечень.*матер)/i, type: "statement" },
];

interface ExistingSection {
  id: string;
  name: string;
}

function matchSectionByFilename(
  fileName: string,
  existingSections: ExistingSection[]
): { sectionId: string | null; sectionName: string | null; confidence: number } {
  const baseName = fileName.replace(/\.[^.]+$/, "");

  for (const sp of SECTION_PATTERNS) {
    const match = baseName.match(sp.pattern);
    if (match) {
      let detectedName = sp.name;
      if (match[1]) detectedName = detectedName.replace("$1", match[1]);

      const existing = existingSections.find(
        (s) => s.name.toLowerCase().includes(detectedName.toLowerCase()) ||
               detectedName.toLowerCase().includes(s.name.toLowerCase())
      );
      if (existing) {
        return { sectionId: existing.id, sectionName: existing.name, confidence: 0.9 };
      }
      return { sectionId: null, sectionName: detectedName, confidence: 0.7 };
    }
  }

  const normalizedFile = baseName.toLowerCase().replace(/[_\-\s.]+/g, " ");
  for (const sec of existingSections) {
    const secWords = sec.name.toLowerCase().split(/\s+/);
    const matchCount = secWords.filter(
      (w) => w.length > 1 && normalizedFile.includes(w)
    ).length;
    if (matchCount > 0 && matchCount / secWords.length >= 0.5) {
      return { sectionId: sec.id, sectionName: sec.name, confidence: 0.6 };
    }
  }

  return { sectionId: null, sectionName: null, confidence: 0 };
}

function detectDocType(fileName: string): string {
  const baseName = fileName.replace(/\.[^.]+$/, "");
  for (const dt of DOC_TYPE_PATTERNS) {
    if (dt.pattern.test(baseName)) return dt.type;
  }
  return "statement";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    if (req.method !== "POST") return Response.json({ error: "Метод не поддерживается." }, { status: 405, headers: corsHeaders });
    const { statementId, organizationId, objectId } = await req.json().catch(() => ({}));
    const { db: supabase, userId, url } = await materialUserClient(req);
    const { statement, path } = await authorizeMaterialStatement(supabase, userId, statementId, url, { organizationId, objectId });
    const fileName = statement.file_name;
    const fileType = statement.file_type;

    const { data: sectionsData, error: sectionsError } = await supabase
      .from("material_sections")
      .select("id, name")
      .eq("object_id", statement.object_id).eq("organization_id", statement.organization_id);

    if (sectionsError) throw new MaterialAccessError(503, "Разделы недоступны.");
    const existingSections: ExistingSection[] = (sectionsData || []) as ExistingSection[];

    // Check learned rules
    const { data: rulesData, error: rulesError } = await supabase
      .from("classification_rules")
      .select("pattern, section_name, doc_type")
      .eq("organization_id", statement.organization_id);

    if (rulesError) throw new MaterialAccessError(503, "Правила классификации недоступны.");
    const rules = (rulesData || []) as Array<{ pattern: string; section_name: string; doc_type: string }>;
    const baseName = (fileName || "").replace(/\.[^.]+$/, "").toLowerCase();

    let sectionId: string | null = null;
    let sectionName: string | null = null;
    let docType = detectDocType(fileName || "");
    let confidence = 0;
    let method = "none";

    const isExcel = fileType === "xlsx" || (fileName || "").toLowerCase().endsWith(".xlsx") || (fileName || "").toLowerCase().endsWith(".xls");

    // For Excel files, default doc type to "statement" (most common for xlsx in this context)
    if (isExcel && docType === "statement") {
      console.log(`[classify-document] Excel file detected, will skip AI analysis`);
    }

    // Step 0: Check learned rules
    for (const rule of rules) {
      if (baseName.includes(rule.pattern.toLowerCase())) {
        const matchedSection = existingSections.find(
          (s) => s.name.toLowerCase() === rule.section_name.toLowerCase()
        );
        if (matchedSection) {
          sectionId = matchedSection.id;
          sectionName = matchedSection.name;
          docType = rule.doc_type || docType;
          confidence = 0.95;
          method = "learned_rule";
          console.log(`[classify-document] Matched by learned rule: section="${sectionName}", docType="${docType}"`);
          break;
        }
      }
    }

    // Step 1: Filename pattern matching
    if (!sectionId && confidence < 0.5) {
      const fileResult = matchSectionByFilename(fileName || "", existingSections);
      if (fileResult.confidence > confidence) {
        sectionId = fileResult.sectionId;
        sectionName = fileResult.sectionName;
        confidence = fileResult.confidence;
        method = "filename";
        console.log(`[classify-document] Matched by filename: section="${sectionName}", confidence=${confidence}`);
      }
    }

    // Step 2: AI classification — ONLY for PDFs with low confidence
    if (confidence < 0.5 && fileType === "pdf" && !isExcel) {
      const lovableApiKey = Deno.env.get("LOVABLE_API_KEY");
      if (lovableApiKey) {
        try {
          console.log(`[classify-document] Attempting AI classification for PDF`);
          const pdfBytes = await downloadMaterialPdf(supabase, path);
          {
            const sample = pdfBytes.subarray(0, 524288);
            let binary = "";
            for (let i = 0; i < sample.length; i += 16384) binary += String.fromCharCode(...sample.subarray(i, i + 16384));
            const pdfBase64 = btoa(binary);

            const sectionsList = existingSections.map((s) => s.name).join(", ");

            const prompt = `Проанализируй этот строительный/проектный PDF документ.

Определи:
1. К какому разделу проекта относится этот документ.
   Существующие разделы: ${sectionsList || "нет"}
   Стандартные сокращения: ЭОМ, ОВ, ВК, АР, КЖ, КМ, СС, ТМ, ПС, АК, НВК, НТС, ПОС, ГП, ТХ, АСУ, СКС, ИОС
2. Тип документа: "statement" (ведомость/спецификация), "kp" (коммерческое предложение), "estimate" (смета), "drawing" (чертёж), "other"

Ответь СТРОГО в JSON:
{"section_name": "ОВ", "doc_type": "statement", "confidence": 0.8}

Если не можешь определить раздел, поставь section_name: null.
Не добавляй текст кроме JSON.`;

            const aiResponse = await documentAiResponse({
              organizationId, userId, domain: "materials", prompt,
              dataUrl: `data:application/pdf;base64,${pdfBase64}`, maxOutput: 500,
            }, () => fetch(
              "https://ai.gateway.lovable.dev/v1/chat/completions",
              {
                method: "POST",
                signal: AbortSignal.timeout(30000),
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${lovableApiKey}`,
                },
                body: JSON.stringify({
                  model: "google/gemini-2.5-flash-lite",
                  messages: [
                    {
                      role: "user",
                      content: [
                        { type: "text", text: prompt },
                        {
                          type: "image_url",
                          image_url: { url: `data:application/pdf;base64,${pdfBase64}` },
                        },
                      ],
                    },
                  ],
                  temperature: 0.1,
                  max_tokens: 500,
                }),
              }
            ));

            if (aiResponse.ok) {
              const aiData = await aiResponse.json();
              let content = aiData.choices?.[0]?.message?.content || "{}";
              content = content.replace(/```json\s*/g, "").replace(/```\s*/g, "").trim();

              try {
                const aiResult = JSON.parse(content);
                console.log(`[classify-document] AI result: section="${aiResult.section_name}", docType="${aiResult.doc_type}", confidence=${aiResult.confidence}`);
                if (aiResult.section_name && aiResult.confidence > 0.5) {
                  const matchedSection = existingSections.find(
                    (s) =>
                      s.name.toLowerCase() === aiResult.section_name.toLowerCase() ||
                      s.name.toLowerCase().includes(aiResult.section_name.toLowerCase()) ||
                      aiResult.section_name.toLowerCase().includes(s.name.toLowerCase())
                  );
                  sectionId = matchedSection?.id || null;
                  sectionName = aiResult.section_name;
                  docType = aiResult.doc_type || docType;
                  confidence = aiResult.confidence * 0.8;
                  method = "ai";
                }
              } catch (parseErr) {
                console.error("[classify-document] Failed to parse AI response");
              }
            } else {
              console.error(`[classify-document] AI request failed: ${aiResponse.status}`);
            }
          }
        } catch (aiErr) {
          if (aiErr instanceof MaterialAccessError) throw aiErr;
          console.error("[classify-document] AI classification unavailable");
        }
      } else {
        console.warn("[classify-document] No LOVABLE_API_KEY, skipping AI");
      }
    }

    const classificationStatus = confidence >= 0.5 ? "classified" : "unclassified";

    let targetFolderId: string | null = null;
    let targetSectionId = sectionId;

    if (sectionId && confidence >= 0.5) {
      const folderType = docType === "statement" || docType === "kp" ? "materials" : "general_docs";

      const { data: foldersData } = await supabase
        .from("material_folders")
        .select("id")
        .eq("section_id", sectionId)
        .eq("object_id", statement.object_id).eq("organization_id", statement.organization_id)
        .eq("type", folderType)
        .limit(1);

      if (foldersData && foldersData.length > 0) {
        targetFolderId = (foldersData[0] as any).id;
      }
    }

    console.log(`[classify-document] Done: status="${classificationStatus}", section="${sectionName}", method="${method}", confidence=${confidence}`);

    return new Response(
      JSON.stringify({
        success: true,
        sectionId: targetSectionId,
        sectionName,
        folderId: targetFolderId,
        docType,
        confidence,
        method,
        classificationStatus, mode: "prepare", saved: false,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    return materialErrorResponse(error, corsHeaders);
  }
});
