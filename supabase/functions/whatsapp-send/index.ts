// Supabase Edge Function: whatsapp-send
// Dispatches queued WhatsApp messages or a single bill via Meta WhatsApp Business Cloud API.
// Credentials (WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID) live ONLY in Supabase Secrets.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

function getCorsHeaders(req: Request) {
  const allowed = (Deno.env.get("ALLOWED_ORIGINS") ?? "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  const origin = req.headers.get("Origin") ?? "";
  const allowOrigin =
    allowed.length === 0 ? "*" : allowed.includes(origin) ? origin : allowed[0]!;
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Vary": "Origin",
  };
}

function json(req: Request, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...getCorsHeaders(req), "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: getCorsHeaders(req) });
  if (req.method !== "POST") return json(req, { error: "Method not allowed" }, 405);

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json(req, { error: "Unauthorized" }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return json(req, { error: "Invalid session" }, 401);

    const body = await req.json();
    const { salon_id, campaign_id, message_id, to, message, bill_id } = body;
    if (!salon_id || typeof salon_id !== "string") {
      return json(req, { error: "salon_id is required" }, 400);
    }

    const admin = createClient(supabaseUrl, serviceKey);
    const [{ data: isAdmin }, { data: membership }] = await Promise.all([
      admin.from("platform_admins").select("user_id").eq("user_id", user.id).maybeSingle(),
      admin
        .from("salon_users")
        .select("role, is_active, granted_features")
        .eq("salon_id", salon_id)
        .eq("user_id", user.id)
        .maybeSingle(),
    ]);

    const features: string[] = Array.isArray(membership?.granted_features)
      ? membership.granted_features
      : [];
    const isOwnerOrMgr = Boolean(
      membership?.is_active &&
        (membership.role === "salon_owner" || membership.role === "salon_manager"),
    );
    const isDirectBill = Boolean(bill_id || (to && message));
    const canDispatch =
      Boolean(isAdmin) ||
      isOwnerOrMgr ||
      (membership?.is_active &&
        (isDirectBill ? features.includes("billing") : features.includes("marketing")));

    if (!canDispatch) return json(req, { error: "Forbidden" }, 403);

    const token = Deno.env.get("WHATSAPP_ACCESS_TOKEN");
    const phoneId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID");
    if (!token || !phoneId) {
      return json(req, { error: "WhatsApp Cloud API secrets not configured on server" }, 503);
    }

    // Direct bill send path from billing.tsx
    if (isDirectBill) {
      const normalizedPhone = String(to ?? "").replace(/\D/g, "");
      const textBody = String(message ?? "").slice(0, 1000);
      if (normalizedPhone.length < 8 || !textBody) {
        return json(req, { error: "Valid recipient phone and message are required" }, 400);
      }

      if (bill_id) {
        const { data: billRow } = await admin
          .from("bills")
          .select("id")
          .eq("id", bill_id)
          .eq("salon_id", salon_id)
          .maybeSingle();
        if (!billRow) return json(req, { error: "Bill not found in this salon" }, 404);
      }

      const resp = await fetch(`https://graph.facebook.com/v20.0/${phoneId}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: normalizedPhone,
          type: "template",
          template: {
            name: "salon_bill_receipt",
            language: { code: "en" },
            components: [{ type: "body", parameters: [{ type: "text", text: textBody }] }],
          },
        }),
      });
      const metaBody = await resp.json();
      if (!resp.ok || !metaBody.messages?.[0]?.id) {
        return json(req, { error: metaBody.error?.message ?? `HTTP ${resp.status}` }, 502);
      }
      return json(req, { ok: true, provider_message_id: metaBody.messages[0].id });
    }

    // Queued campaign / single message dispatch path
    let query = admin
      .from("messages")
      .select("*")
      .eq("salon_id", salon_id)
      .eq("status", "queued")
      .limit(50);
    if (campaign_id) query = query.eq("campaign_id", campaign_id);
    if (message_id) query = query.eq("id", message_id);

    const { data: messages, error } = await query;
    if (error) throw error;

    let sent = 0;
    let failed = 0;

    for (const msg of messages ?? []) {
      const normalizedPhone = String(msg.recipient_phone ?? "").replace(/\D/g, "");
      if (normalizedPhone.length < 8) {
        await admin.from("messages").update({
          status: "failed",
          error_message: "Invalid recipient phone number",
        }).eq("id", msg.id).eq("salon_id", salon_id);
        failed++;
        continue;
      }

      const resp = await fetch(`https://graph.facebook.com/v20.0/${phoneId}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: normalizedPhone,
          type: "template",
          template: {
            name: msg.template_name || "salon_offer_general",
            language: { code: "en" },
            components: [{ type: "body", parameters: [{ type: "text", text: String(msg.body ?? "").slice(0, 1000) }] }],
          },
        }),
      });

      const metaBody = await resp.json();
      if (resp.ok && metaBody.messages?.[0]?.id) {
        await admin.from("messages").update({
          status: "sent",
          provider_message_id: metaBody.messages[0].id,
          sent_at: new Date().toISOString(),
        }).eq("id", msg.id).eq("salon_id", salon_id);
        sent++;
      } else {
        await admin.from("messages").update({
          status: "failed",
          error_message: metaBody.error?.message ?? `HTTP ${resp.status}`,
        }).eq("id", msg.id).eq("salon_id", salon_id);
        failed++;
      }
    }

    if (campaign_id) {
      const { data: existingCamp } = await admin
        .from("campaigns")
        .select("sent_count, failed_count")
        .eq("id", campaign_id)
        .eq("salon_id", salon_id)
        .maybeSingle();

      if (existingCamp) {
        const nextSent = Number(existingCamp.sent_count ?? 0) + sent;
        const nextFailed = Number(existingCamp.failed_count ?? 0) + failed;
        await admin.from("campaigns").update({
          status: nextFailed > 0 && nextSent === 0 ? "failed" : "completed",
          sent_count: nextSent,
          failed_count: nextFailed,
        }).eq("id", campaign_id).eq("salon_id", salon_id);
      }
    }

    return json(req, { processed: (messages ?? []).length, sent, failed });
  } catch (err) {
    return json(req, { error: err instanceof Error ? err.message : "Unknown error" }, 500);
  }
});
