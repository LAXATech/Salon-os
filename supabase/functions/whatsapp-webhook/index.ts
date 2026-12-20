// Supabase Edge Function: whatsapp-webhook
// Handles Meta WhatsApp Cloud API verification & delivery/opt-out webhook events.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (req.method === "GET") {
    const mode = url.searchParams.get("hub.mode");
    const token = url.searchParams.get("hub.verify_token");
    const challenge = url.searchParams.get("hub.challenge");
    const expected = Deno.env.get("WHATSAPP_WEBHOOK_VERIFY_TOKEN");
    if (mode === "subscribe" && token && expected && token === expected) {
      return new Response(challenge ?? "", { status: 200 });
    }
    return new Response("Forbidden", { status: 403 });
  }

  try {
    const payload = await req.json();
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const value = change.value ?? {};
        for (const st of value.statuses ?? []) {
          const mapped = st.status === "delivered" ? "delivered" : st.status === "read" ? "read" : st.status === "failed" ? "failed" : "sent";
          await admin.from("messages").update({
            status: mapped,
            delivered_at: mapped === "delivered" || mapped === "read" ? new Date().toISOString() : undefined,
            error_message: st.errors?.[0]?.title ?? "",
          }).eq("provider_message_id", st.id);
        }

        for (const incoming of value.messages ?? []) {
          const text = String(incoming.text?.body ?? "").trim().toUpperCase();
          if (text === "STOP" || text === "UNSUBSCRIBE") {
            await admin.from("customers").update({ opted_out: true, marketing_consent: false }).eq("phone", incoming.from);
          }
        }
      }
    }

    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "Content-Type": "application/json" } });
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : "Error" }), { status: 500 });
  }
});
