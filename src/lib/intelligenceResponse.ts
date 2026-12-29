// The gateway persists one complete answer before emitting its SSE frames.
export async function readIntelligenceResponse(stream: ReadableStream<Uint8Array>) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "", content = "";
  let drafts: unknown[] = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (payload === "[DONE]") {
          if (!content.trim()) throw new Error("AI вернул пустой ответ.");
          return { content, drafts };
        }
        let event;
        try { event = JSON.parse(payload); }
        catch { throw new Error("Ошибка чтения ответа AI."); }
        if (Array.isArray(event?.drafts)) drafts = event.drafts;
        const delta = event?.choices?.[0]?.delta?.content;
        if (typeof delta === "string") content += delta;
      }
    }
    throw new Error("Ответ AI прервался. Проверьте историю диалога перед повторной отправкой.");
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
