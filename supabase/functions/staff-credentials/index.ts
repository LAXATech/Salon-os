// Supabase Edge Function: Owner-created Staff User ID + Password provisioning
// Maps a human-friendly login_id (e.g. "kumar01") to a synthetic email inside Supabase Auth
// so staff only ever enter User ID + Password.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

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

const VALID_FEATURES = new Set([
  "dashboard",
  "billing",
  "customers",
  "services",
  "daybook",
  "staff",
  "marketing",
  "inventory",
  "reports",
  "settings",
]);

function sanitizeFeatures(raw: unknown): string[] {
  if (!Array.isArray(raw)) return ["billing"];
  const filtered = Array.from(
    new Set(raw.map((v) => String(v).trim()).filter((v) => VALID_FEATURES.has(v))),
  );
  return filtered.length > 0 ? filtered : ["billing"];
}

function json(req: Request, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...getCorsHeaders(req), "Content-Type": "application/json" },
  });
}

function toSyntheticEmail(salonId: string, loginId: string): string {
  const cleanId = loginId.trim().toLowerCase().replace(/[^a-z0-9._-]/g, "");
  const prefix = salonId.replace(/[^a-z0-9]/gi, "").slice(0, 8).toLowerCase();
  return `${cleanId}.${prefix}@staff.internal`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: getCorsHeaders(req) });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      return json(req, { error: "Server configuration missing" }, 500);
    }

    const authHeader = req.headers.get("Authorization") ?? "";
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const { data: callerData, error: callerErr } = await userClient.auth.getUser();
    if (callerErr || !callerData.user) {
      return json(req, { error: "Unauthorized" }, 401);
    }

    const body = await req.json();
    const action:
      | "create"
      | "create_salon_owner"
      | "reset_owner_password"
      | "update_permissions"
      | "reset_password"
      | "toggle_active" = body.action ?? "create";

    // VN Company Super Admin action: create a new Salon + Owner login directly inside the app
    if (action === "create_salon_owner") {
      const { data: isAdmin } = await adminClient
        .from("platform_admins")
        .select("user_id")
        .eq("user_id", callerData.user.id)
        .maybeSingle();
      if (!isAdmin) {
        return json(req, { error: "Only VN Company Super Admin can create salons" }, 403);
      }

      const salonName = String(body.salon_name ?? "").trim();
      const salonPhone = String(body.salon_phone ?? "").trim();
      const ownerName = String(body.owner_name ?? salonName).trim();
      const ownerEmail = String(body.owner_email ?? "").trim().toLowerCase();
      const ownerPassword = String(body.owner_password ?? "");
      const defaultTaxEnabled = Boolean(body.default_tax_enabled ?? false);

      if (salonName.length < 2) return json(req, { error: "Salon name is required" }, 400);
      if (!ownerEmail.includes("@")) return json(req, { error: "Valid owner email is required" }, 400);
      if (ownerPassword.length < 8) {
        return json(req, { error: "Owner password must be at least 8 characters" }, 400);
      }

      const { data: ownerCreated, error: ownerErr } = await adminClient.auth.admin.createUser({
        email: ownerEmail,
        password: ownerPassword,
        email_confirm: true,
        user_metadata: { full_name: ownerName },
      });
      if (ownerErr || !ownerCreated.user) {
        return json(req, { error: ownerErr?.message ?? "Failed to create owner account" }, 400);
      }

      const ownerUserId = ownerCreated.user.id;
      try {
        const { error: profErr } = await adminClient.from("profiles").upsert({
          id: ownerUserId,
          full_name: ownerName,
          email: ownerEmail,
          phone: salonPhone,
        });
        if (profErr) throw profErr;

        const { data: salon, error: salonErr } = await adminClient
          .from("salons")
          .insert({
            name: salonName,
            phone: salonPhone,
            email: ownerEmail,
            status: "active",
            default_tax_enabled: defaultTaxEnabled,
          })
          .select("*")
          .single();

        if (salonErr || !salon) throw new Error(salonErr?.message ?? "Failed to create salon");

        const { error: suErr } = await adminClient.from("salon_users").upsert(
          {
            salon_id: salon.id,
            user_id: ownerUserId,
            role: "salon_owner",
            is_active: true,
            granted_features: null,
          },
          { onConflict: "salon_id,user_id" },
        );
        if (suErr) throw suErr;

        await adminClient.from("activity_logs").insert({
          salon_id: salon.id,
          actor_id: callerData.user.id,
          action: "salon_created",
          metadata: { owner_email: ownerEmail },
        });

        return json(req, { salon, owner_user_id: ownerUserId, owner_email: ownerEmail });
      } catch (err) {
        await adminClient.auth.admin.deleteUser(ownerUserId);
        return json(req, { error: err instanceof Error ? err.message : "Failed to create salon" }, 400);
      }
    }

    // VN Company Super Admin action: reset a salon owner's password
    if (action === "reset_owner_password") {
      const { data: isAdmin } = await adminClient
        .from("platform_admins")
        .select("user_id")
        .eq("user_id", callerData.user.id)
        .maybeSingle();
      if (!isAdmin) {
        return json(req, { error: "Only VN Company Super Admin can reset owner passwords" }, 403);
      }

      const salonId = String(body.salon_id ?? "");
      const password = String(body.password ?? "");
      if (!salonId) return json(req, { error: "salon_id is required" }, 400);
      if (password.length < 8) {
        return json(req, { error: "Password must be at least 8 characters" }, 400);
      }

      const { data: ownerRow, error: ownerLookupErr } = await adminClient
        .from("salon_users")
        .select("user_id")
        .eq("salon_id", salonId)
        .eq("role", "salon_owner")
        .eq("is_active", true)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();

      if (ownerLookupErr || !ownerRow?.user_id) {
        return json(req, { error: "Active salon owner not found" }, 404);
      }

      const { error: pwErr } = await adminClient.auth.admin.updateUserById(ownerRow.user_id, {
        password,
      });
      if (pwErr) return json(req, { error: pwErr.message }, 400);
      await adminClient.from("activity_logs").insert({
        salon_id: salonId,
        actor_id: callerData.user.id,
        action: "owner_password_reset",
        metadata: {},
      });
      return json(req, { ok: true });
    }

    const salonId: string = body.salon_id ?? "";
    if (!salonId) return json(req, { error: "salon_id is required" }, 400);

    // Verify caller is salon_owner or platform_admin
    const [{ data: isAdmin }, { data: membership }] = await Promise.all([
      adminClient.from("platform_admins").select("user_id").eq("user_id", callerData.user.id).maybeSingle(),
      adminClient
        .from("salon_users")
        .select("role, is_active")
        .eq("salon_id", salonId)
        .eq("user_id", callerData.user.id)
        .maybeSingle(),
    ]);

    const isAllowed = Boolean(isAdmin) || (membership?.role === "salon_owner" && membership?.is_active);
    if (!isAllowed) {
      return json(req, { error: "Only the salon owner or company admin can manage staff logins" }, 403);
    }

    if (action === "create") {
      const loginId = String(body.login_id ?? "").trim().toLowerCase();
      const password = String(body.password ?? "");
      const displayName = String(body.display_name ?? loginId).trim();
      const allowedFeatures = sanitizeFeatures(body.allowed_features);

      if (loginId.length < 3 || !/^[a-z0-9._-]+$/i.test(loginId)) {
        return json(req, { error: "User ID must be at least 3 letters/numbers (a-z, 0-9, ., _, -)" }, 400);
      }
      if (password.length < 6) {
        return json(req, { error: "Password must be at least 6 characters" }, 400);
      }

      const { data: clash } = await adminClient
        .from("salon_staff_credentials")
        .select("id")
        .ilike("login_id", loginId)
        .maybeSingle();
      if (clash) {
        return json(req, { error: `User ID "${loginId}" is already taken. Try adding numbers or salon prefix.` }, 409);
      }

      const syntheticEmail = toSyntheticEmail(salonId, loginId);

      const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
        email: syntheticEmail,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: displayName,
          login_id: loginId,
          salon_id: salonId,
        },
      });
      if (createErr || !created.user) {
        return json(req, { error: createErr?.message ?? "Failed to create staff user" }, 400);
      }

      const userId = created.user.id;
      try {
        const { error: profErr } = await adminClient.from("profiles").upsert({
          id: userId,
          full_name: displayName,
          email: syntheticEmail,
          phone: "",
        });
        if (profErr) throw profErr;

        const { error: suErr } = await adminClient.from("salon_users").upsert(
          {
            salon_id: salonId,
            user_id: userId,
            role: "salon_staff",
            is_active: true,
            granted_features: allowedFeatures,
          },
          { onConflict: "salon_id,user_id" },
        );
        if (suErr) throw suErr;

        const { data: cred, error: credErr } = await adminClient
          .from("salon_staff_credentials")
          .insert({
            salon_id: salonId,
            user_id: userId,
            login_id: loginId,
            synthetic_email: syntheticEmail,
            display_name: displayName,
            allowed_features: allowedFeatures,
            is_active: true,
            created_by: callerData.user.id,
          })
          .select("*")
          .single();

        if (credErr) throw credErr;
        return json(req, { credential: cred });
      } catch (err) {
        await adminClient.auth.admin.deleteUser(userId);
        return json(req, { error: err instanceof Error ? err.message : "Failed to create staff login" }, 400);
      }
    }

    const credentialId = String(body.credential_id ?? "");
    const { data: existing, error: existingErr } = await adminClient
      .from("salon_staff_credentials")
      .select("*")
      .eq("id", credentialId)
      .eq("salon_id", salonId)
      .single();

    if (existingErr || !existing) {
      return json(req, { error: "Staff credential not found" }, 404);
    }

    if (action === "reset_password") {
      const password = String(body.password ?? "");
      if (password.length < 6) {
        return json(req, { error: "Password must be at least 6 characters" }, 400);
      }
      const { error: pwErr } = await adminClient.auth.admin.updateUserById(existing.user_id, {
        password,
      });
      if (pwErr) return json(req, { error: pwErr.message }, 400);
      await adminClient.from("activity_logs").insert({
        salon_id: salonId,
        actor_id: callerData.user.id,
        action: "staff_password_reset",
        metadata: { login_id: existing.login_id },
      });
      return json(req, { ok: true });
    }

    if (action === "update_permissions") {
      const allowedFeatures = sanitizeFeatures(body.allowed_features);

      await adminClient
        .from("salon_users")
        .update({ granted_features: allowedFeatures })
        .eq("salon_id", salonId)
        .eq("user_id", existing.user_id);

      const { data: updated, error: updErr } = await adminClient
        .from("salon_staff_credentials")
        .update({ allowed_features: allowedFeatures, updated_at: new Date().toISOString() })
        .eq("id", credentialId)
        .select("*")
        .single();
      if (updErr) return json(req, { error: updErr.message }, 400);
      return json(req, { credential: updated });
    }

    if (action === "toggle_active") {
      const nextActive = Boolean(body.is_active);
      await adminClient
        .from("salon_users")
        .update({ is_active: nextActive })
        .eq("salon_id", salonId)
        .eq("user_id", existing.user_id);

      const { data: updated, error: updErr } = await adminClient
        .from("salon_staff_credentials")
        .update({ is_active: nextActive, updated_at: new Date().toISOString() })
        .eq("id", credentialId)
        .select("*")
        .single();
      if (updErr) return json(req, { error: updErr.message }, 400);
      return json(req, { credential: updated });
    }

    return json(req, { error: "Unsupported action" }, 400);
  } catch (err) {
    return json(req, { error: err instanceof Error ? err.message : "Unexpected error" }, 500);
  }
});
