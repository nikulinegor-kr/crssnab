import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const {
      message,
      stack,
      url,
      user_agent,
      severity,
      context,
      organization_id,
    } = body ?? {};

    if (!message || typeof message !== "string") {
      return new Response(
        JSON.stringify({ error: "message is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    // Try resolve user from JWT (optional)
    let userId: string | null = null;
    const authHeader = req.headers.get("Authorization");
    if (authHeader?.startsWith("Bearer ")) {
      const token = authHeader.replace("Bearer ", "");
      const { data } = await supabase.auth.getUser(token);
      userId = data?.user?.id ?? null;
    }

    // Организация записывается только если отправитель вошёл и действительно в ней состоит;
    // иначе запись остаётся без организации и не попадает в чужой журнал.
    let orgId: string | null = null;
    if (userId && typeof organization_id === "string" && /^[0-9a-f-]{36}$/i.test(organization_id)) {
      const { data: member, error: memberError } = await supabase.rpc("user_has_org_access", {
        _user_id: userId, _org_id: organization_id,
      });
      if (!memberError && member === true) orgId = organization_id;
    }

    const truncate = (s: unknown, n: number) =>
      typeof s === "string" ? s.slice(0, n) : null;

    const { error } = await supabase.from("client_error_logs").insert({
      user_id: userId,
      organization_id: orgId,
      severity: ["error", "warning", "info"].includes(severity)
        ? severity
        : "error",
      message: truncate(message, 2000)!,
      stack: truncate(stack, 8000),
      url: truncate(url, 1000),
      user_agent: truncate(user_agent, 500),
      context: context ?? {},
    });

    if (error) {
      console.error("Insert error:", error);
      return new Response(
        JSON.stringify({ error: error.message }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "unknown";
    return new Response(JSON.stringify({ error: msg }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
