// Supabase Edge Function: process-reminders
// Authenticated scheduled job to queue due service recall reminders.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function getIstToday(): string {
  const istMs = Date.now() + 5.5 * 60 * 60 * 1000;
  return new Date(istMs).toISOString().slice(0, 10);
}

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  const cronSecret = Deno.env.get("CRON_SECRET") ?? "";
  const authHeader = req.headers.get("Authorization") ?? "";
  const expected = `Bearer ${cronSecret}`;
  if (!cronSecret || !timingSafeEqual(authHeader, expected)) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const today = getIstToday();

    const { data: dueReminders, error } = await admin
      .from("reminders")
      .select("id, salon_id, customer_id, service_name, customers(full_name, phone, marketing_consent, opted_out), salons(name)")
      .eq("status", "pending")
      .is("message_id", null)
      .lte("due_date", today)
      .limit(100);

    if (error) throw error;

    let queued = 0;
    for (const rem of dueReminders ?? []) {
      const cust = rem.customers as unknown as {
        full_name: string;
        phone: string;
        marketing_consent: boolean;
        opted_out: boolean;
      } | null;
      const salon = rem.salons as unknown as { name: string } | null;
      if (!cust || cust.opted_out || !cust.marketing_consent) {
        await admin.from("reminders").update({ status: "cancelled" }).eq("id", rem.id);
        continue;
      }

      const body = `Hi ${cust.full_name}, it is time for your next ${rem.service_name} at ${salon?.name ?? "our salon"}!`;
      const { data: msg, error: msgErr } = await admin
        .from("messages")
        .insert({
          salon_id: rem.salon_id,
          customer_id: rem.customer_id,
          recipient_phone: cust.phone,
          message_type: "recall",
          template_name: "service_recall_reminder",
          body,
          status: "queued",
        })
        .select("id")
        .single();

      if (msgErr || !msg?.id) continue;

      await admin.from("reminders").update({ message_id: msg.id }).eq("id", rem.id);
      queued++;
    }

    return new Response(JSON.stringify({ queued, date: today }), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : "Error" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
});
