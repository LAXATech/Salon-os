// Supabase Edge Function: staff-login
// Rate-limited 2-field staff sign-in (User ID + Password) without exposing internal synthetic emails.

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

function json(req: Request, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...getCorsHeaders(req), "Content-Type": "application/json" },
  });
}

// Per-isolate burst rate limiter (supplement with gateway/WAF limits in production)
const attempts = new Map<string, { count: number; resetAt: number }>();
const WINDOW_MS = 60_000;
const MAX_ATTEMPTS = 12;

function isRateLimited(key: string): boolean {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || now > entry.resetAt) {
    attempts.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_ATTEMPTS;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: getCorsHeaders(req) });
  if (req.method !== "POST") return json(req, { error: "Method not allowed" }, 405);

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      return json(req, { error: "Server configuration missing" }, 500);
    }

    const body = await req.json();
    const loginId = String(body.login_id ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    if (loginId.length < 3 || !password) {
      return json(req, { error: "Invalid User ID or password" }, 400);
    }

    const clientIp = (req.headers.get("x-forwarded-for") ?? "unknown").split(",")[0]?.trim() || "unknown";
    if (isRateLimited(`${clientIp}:${loginId}`)) {
      return json(req, { error: "Too many login attempts. Please wait a minute and try again." }, 429);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const { data: syntheticEmail } = await adminClient.rpc("resolve_staff_login_email", {
      p_login_id: loginId,
    });

    if (!syntheticEmail || typeof syntheticEmail !== "string") {
      return json(req, { error: "Invalid User ID or password" }, 401);
    }

    const authClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: signInData, error: signInErr } = await authClient.auth.signInWithPassword({
      email: syntheticEmail,
      password,
    });

    if (signInErr || !signInData.session) {
      return json(req, { error: "Invalid User ID or password" }, 401);
    }

    return json(req, {
      access_token: signInData.session.access_token,
      refresh_token: signInData.session.refresh_token,
    });
  } catch {
    return json(req, { error: "Invalid User ID or password" }, 500);
  }
});
