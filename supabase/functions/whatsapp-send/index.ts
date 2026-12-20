// Supabase Edge Function: whatsapp-send
// Dispatches queued WhatsApp messages via Meta WhatsApp Business Cloud API.
// Credentials (WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID) live ONLY in Supabase Secrets.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: corsHeaders });

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;

    const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return new Response(JSON.stringify({ error: "Invalid session" }), { status: 401, headers: corsHeaders });

    const { salon_id, campaign_id, message_id } = await req.json();
    if (!salon_id) return new Response(JSON.stringify({ error: "salon_id is required" }), { status: 400, headers: corsHeaders });

    const admin = createClient(supabaseUrl, serviceKey);
    const { data: hasAccess } = await userClient.rpc("has_salon_access", { target_salon: salon_id });
    if (!hasAccess) return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers: corsHeaders });

    const token = Deno.env.get("WHATSAPP_ACCESS_TOKEN");
    const phoneId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID");

    let query = admin.from("messages").select("*").eq("salon_id", salon_id).eq("status", "queued").limit(50);
    if (campaign_id) query = query.eq("campaign_id", campaign_id);
    if (message_id) query = query.eq("id", message_id);

    const { data: messages, error } = await query;
    if (error) throw error;

    let sent = 0;
    let failed = 0;

    for (const msg of messages ?? []) {
      const normalizedPhone = msg.recipient_phone.replace(/[^0-9]/g, "");
      if (!token || !phoneId) {
        await admin.from("messages").update({
          status: "failed",
          error_message: "WhatsApp Cloud API secrets not configured on server",
        }).eq("id", msg.id);
        failed++;
        continue;
      }

      const payload: Record<string, unknown> = {
        messaging_product: "whatsapp",
        to: normalizedPhone,
        type: "template",
        template: {
          name: msg.template_name || "salon_offer_general",
          language: { code: "en" },
          components: [
            { type: "body", parameters: [{ type: "text", text: msg.body.slice(0, 1000) }] },
          ],
        },
      };

      const resp = await fetch(`https://graph.facebook.com/v20.0/${phoneId}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const body = await resp.json();
      if (resp.ok && body.messages?.[0]?.id) {
        await admin.from("messages").update({
          status: "sent",
          provider_message_id: body.messages[0].id,
          sent_at: new Date().toISOString(),
        }).eq("id", msg.id);
        sent++;
      } else {
        await admin.from("messages").update({
          status: "failed",
          error_message: body.error?.message ?? `HTTP ${resp.status}`,
        }).eq("id", msg.id);
        failed++;
      }
    }

    if (campaign_id) {
      await admin.from("campaigns").update({
        status: failed > 0 && sent === 0 ? "failed" : "completed",
        sent_count: sent,
        failed_count: failed,
      }).eq("id", campaign_id);
    }

    return new Response(JSON.stringify({ processed: (messages ?? []).length, sent, failed }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : "Unknown error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
