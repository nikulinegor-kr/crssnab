import { readIntelligenceResponse } from "@/lib/intelligenceResponse";
import { useState, useCallback, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";

export type IntelligenceDraft = { description: string; quantity: number; unit: string; priority?: string; object_id?: string; comments?: string; duplicates?: Array<{ id: string; description: string; status: string }> };
export type AiMessage = { role: "user" | "assistant"; content: string };

export interface PageContext {
  pageName: string;
  url: string;
  summary?: string;
  requestIds?: string[];
}

const CHAT_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/crss-intelligence`;

export function useAiChat() {
  const [drafts, setDrafts] = useState<IntelligenceDraft[]>([]);
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const { toast } = useToast();
  const abortRef = useRef<AbortController | null>(null);

  const loadConversation = useCallback(async (convId: string) => {
    const { data, error } = await supabase
      .from("ai_messages")
      .select("role, content")
      .eq("conversation_id", convId)
      .order("created_at", { ascending: true });

    if (error) {
      console.error("Failed to load messages:", error);
      return;
    }
    setDrafts([]);
    setMessages((data || []) as AiMessage[]);
    setConversationId(convId);
  }, []);

  const ensureConversation = useCallback(async (orgId: string, firstMessage?: string) => {
    if (conversationId) return conversationId;

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("Not authenticated");

    const title = firstMessage
      ? firstMessage.slice(0, 60) + (firstMessage.length > 60 ? "…" : "")
      : "Новый разговор";

    const { data, error } = await supabase
      .from("ai_conversations")
      .insert({ user_id: user.id, organization_id: orgId, title })
      .select("id")
      .single();

    if (error) throw error;
    setConversationId(data.id);
    return data.id;
  }, [conversationId]);

  const sendMessage = useCallback(async (text: string, orgId: string, pageContext?: PageContext, deepOpenai = false) => {
    if (!text.trim() || isLoading || abortRef.current) return false;
    const controller = new AbortController();
    abortRef.current = controller;

    const userMsg: AiMessage = { role: "user", content: text.trim() };
    const last = messages.at(-1);
    const retry = last?.role === "user" && last.content === userMsg.content;
    const allMessages = retry ? messages : [...messages, userMsg];
    let saved = retry;
    setDrafts([]);
    setMessages(allMessages);
    setIsLoading(true);


    let convId: string;

    try {
      convId = await ensureConversation(orgId, messages.length === 0 ? text.trim() : undefined);

      if (!retry) {
        const { error } = await supabase.from("ai_messages").insert({
          conversation_id: convId, role: "user", content: userMsg.content,
        });
        if (error) throw new Error("Не удалось сохранить вопрос.");
        saved = true;
      }

      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error("Войдите в CRSS");
      const resp = await fetch(CHAT_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ organizationId: orgId, messages: allMessages.slice(-20), page: pageContext?.url, requestIds: pageContext?.requestIds, conversationId: convId, deepOpenai }),
        signal: controller.signal,
      });

      if (!resp.ok) {
        const err = await resp.json().catch(() => ({ error: "Ошибка сервера" }));
        throw new Error(err.error || `HTTP ${resp.status}`);
      }

      if (!resp.body) throw new Error("Не удалось получить ответ AI.");
      const result = await readIntelligenceResponse(resp.body);
      setMessages([...allMessages, { role: "assistant", content: result.content }]);
      setDrafts(result.drafts as IntelligenceDraft[]);
      return true;
    } catch (e: any) {
      if (!saved) setMessages(messages);
      if (e.name === "AbortError") return false;
      toast({
        title: "Ошибка",
        description: e.message || "Не удалось получить ответ от AI",
        variant: "destructive",
      });
      return false;
    } finally {
      setIsLoading(false);
      abortRef.current = null;
    }
  }, [messages, isLoading, toast, ensureConversation]);

  const startNewConversation = useCallback(() => {
    setMessages([]);
    setDrafts([]);
    setConversationId(null);
  }, []);

  const stopGeneration = useCallback(() => {
    abortRef.current?.abort();
    setIsLoading(false);
  }, []);

  return {
    messages,
    drafts,
    isLoading,
    conversationId,
    sendMessage,
    loadConversation,
    startNewConversation,
    stopGeneration,
    setConversationId,
  };
}
