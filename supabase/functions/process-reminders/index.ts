// Supabase Edge Function: process-reminders
// Scheduled job to queue and dispatch due service recall reminders.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

Deno.serve(async () => {
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const today = new Date().toISOString().slice(0, 10);

    const { data: dueReminders, error } = await admin
      .from("reminders")
      .select("id, salon_id, customer_id, service_name, customers(full_name, phone, marketing_consent, opted_out), salons(name)")
      .eq("status", "pending")
      .lte("due_date", today)
      .limit(100);

    if (error) throw error;

    let queued = 0;
    for (const rem of dueReminders ?? []) {
      const cust = rem.customers as unknown as { full_name: string; phone: string; marketing_consent: boolean; opted_out: boolean } | null;
      const salon = rem.salons as unknown as { name: string } | null;
      if (!cust || cust.opted_out || !cust.marketing_consent) {
        await admin.from("reminders").update({ status: "cancelled" }).eq("id", rem.id);
        continue;
      }

      const body = `Hi ${cust.full_name}, it is time for your next ${rem.service_name} at ${salon?.name ?? "our salon"}!`;
      const { data: msg } = await admin.from("messages").insert({
        salon_id: rem.salon_id,
        customer_id: rem.customer_id,
        recipient_phone: cust.phone,
        message_type: "recall",
        template_name: "service_recall_reminder",
        body,
        status: "queued",
      }).select("id").single();

      await admin.from("reminders").update({ status: "sent", message_id: msg?.id ?? null }).eq("id", rem.id);
      queued++;
    }

    return new Response(JSON.stringify({ queued }), { headers: { "Content-Type": "application/json" } });
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : "Error" }), { status: 500 });
  }
});
