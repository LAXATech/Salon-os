// Supabase Edge Function: whatsapp-webhook
// Handles Meta WhatsApp Cloud API verification & signature-verified delivery/opt-out webhook events.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function verifySignature(rawBody: string, headerSig: string, appSecret: string): Promise<boolean> {
  if (!appSecret || !headerSig.startsWith("sha256=")) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(appSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody)));
  const expected = "sha256=" + Array.from(mac).map((b) => b.toString(16).padStart(2, "0")).join("");
  return timingSafeEqual(headerSig.toLowerCase(), expected.toLowerCase());
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (req.method === "GET") {
    const mode = url.searchParams.get("hub.mode");
    const token = url.searchParams.get("hub.verify_token");
    const challenge = url.searchParams.get("hub.challenge");
    const expected = Deno.env.get("WHATSAPP_WEBHOOK_VERIFY_TOKEN");
    if (mode === "subscribe" && token && expected && timingSafeEqual(token, expected)) {
      return new Response(challenge ?? "", { status: 200 });
    }
    return new Response("Forbidden", { status: 403 });
  }

  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  try {
    const appSecret = Deno.env.get("WHATSAPP_APP_SECRET") ?? "";
    const sigHeader = req.headers.get("x-hub-signature-256") ?? "";
    const rawBody = await req.text();

    const valid = await verifySignature(rawBody, sigHeader, appSecret);
    if (!valid) {
      return new Response("Forbidden", { status: 403 });
    }

    const payload = JSON.parse(rawBody);
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const value = change.value ?? {};
        for (const st of value.statuses ?? []) {
          if (!st?.id) continue;
          const mapped =
            st.status === "delivered"
              ? "delivered"
              : st.status === "read"
                ? "read"
                : st.status === "failed"
                  ? "failed"
                  : "sent";
          await admin
            .from("messages")
            .update({
              status: mapped,
              delivered_at: mapped === "delivered" || mapped === "read" ? new Date().toISOString() : undefined,
              error_message: st.errors?.[0]?.title ?? "",
            })
            .eq("provider_message_id", st.id);
        }

        for (const incoming of value.messages ?? []) {
          const text = String(incoming.text?.body ?? "").trim().toUpperCase();
          const digits = String(incoming.from ?? "").replace(/\D/g, "");
          if ((text === "STOP" || text === "UNSUBSCRIBE") && digits.length >= 6) {
            await admin
              .from("customers")
              .update({ opted_out: true, marketing_consent: false })
              .or(`phone.eq.${digits},phone.eq.+${digits}`);
          }
        }
      }
    }

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : "Error" }), { status: 500 });
  }
});
