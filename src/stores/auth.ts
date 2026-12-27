import { Session } from "@supabase/supabase-js";
import { create } from "zustand";
import { supabase } from "@/lib/supabase";
import { useAppStore } from "@/stores/app";
import { getFirstAllowedRoute } from "@/lib/accessGrants";
import type { AppFeatureKey, Salon, SalonMembership, SalonRole } from "@/types/database";

type AuthState = {
  session: Session | null;
  ready: boolean;
  workspaceReady: boolean;
  error: string | null;
  setSession: (session: Session | null) => void;
  bootstrap: () => Promise<void>;
  hydrateWorkspace: (userId: string) => Promise<string>;
  signInWithEmail: (email: string, password: string) => Promise<{ error: string | null; route?: string }>;
  signUpSalonOwner: (input: {
    fullName: string;
    salonName: string;
    phone?: string;
    email: string;
    password: string;
  }) => Promise<{ error: string | null; route?: string; needsEmailConfirmation?: boolean }>;
  signInStaffWithId: (
    loginId: string,
    password: string,
  ) => Promise<{ error: string | null; route?: string }>;
  signOut: () => Promise<void>;
};

let authListenerRegistered = false;

function clearWorkspaceState() {
  const appStore = useAppStore.getState();
  appStore.setAdminFlags({ isPlatformAdmin: false, isCompanyAdmin: false });
  appStore.setActiveSalon(null, null, { allowedFeatures: null, accessMode: null });
}

export const useAuthStore = create<AuthState>((set, get) => ({
  session: null,
  ready: false,
  workspaceReady: false,
  error: null,

  setSession: (session) => set({ session, error: null }),

  bootstrap: async () => {
    try {
      const { data, error } = await supabase.auth.getSession();
      if (error) {
        clearWorkspaceState();
        set({ session: null, ready: true, workspaceReady: true, error: error.message });
      } else if (data.session?.user?.id) {
        set({ session: data.session, ready: false, workspaceReady: false, error: null });
        await get().hydrateWorkspace(data.session.user.id);
        set({ ready: true });
      } else {
        set({ session: null, ready: true, workspaceReady: true, error: null });
      }

      if (!authListenerRegistered) {
        authListenerRegistered = true;
        supabase.auth.onAuthStateChange((_event, nextSession) => {
          if (!nextSession) {
            clearWorkspaceState();
            set({ session: null, ready: true, workspaceReady: true, error: null });
            return;
          }
          const prevUserId = get().session?.user?.id;
          set({
            session: nextSession,
            ready: true,
            workspaceReady: prevUserId === nextSession.user.id ? get().workspaceReady : false,
            error: null,
          });
        });
      }
    } catch (err) {
      clearWorkspaceState();
      set({
        session: null,
        ready: true,
        workspaceReady: true,
        error: err instanceof Error ? err.message : "Failed to initialize auth",
      });
    }
  },

  hydrateWorkspace: async (userId: string) => {
    const appStore = useAppStore.getState();
    const [{ data: adminRow }, membershipRes, profileRes] = await Promise.all([
      supabase.from("platform_admins").select("user_id").eq("user_id", userId).maybeSingle(),
      supabase
        .from("salon_users")
        .select("salon_id, role, is_active, granted_features, salons(*)")
        .eq("user_id", userId)
        .eq("is_active", true),
      supabase
        .from("profiles")
        .select("preferred_language")
        .eq("id", userId)
        .maybeSingle(),
    ]);

    if (profileRes.data?.preferred_language === "en" || profileRes.data?.preferred_language === "ta") {
      appStore.setLanguage(profileRes.data.preferred_language);
    }

    const isPlatformAdmin = Boolean(adminRow);
    appStore.setAdminFlags({ isPlatformAdmin, isCompanyAdmin: isPlatformAdmin });

    let memberships = (membershipRes.data ?? []) as unknown as SalonMembership[];
    if (membershipRes.error && membershipRes.error.message.toLowerCase().includes("granted_features")) {
      const fallback = await supabase
        .from("salon_users")
        .select("salon_id, role, is_active, salons(*)")
        .eq("user_id", userId)
        .eq("is_active", true);
      memberships = (fallback.data ?? []) as unknown as SalonMembership[];
    }

    if (isPlatformAdmin) {
      set({ workspaceReady: true });
      const current = appStore.activeSalon;
      if (current && appStore.accessMode === "inspect") {
        return "/(app)/(tabs)/dashboard";
      }
      return "/(app)/admin";
    }

    let activeMembership =
      memberships.find((m) => m.salons?.status === "active") ?? memberships[0] ?? null;

    if (!activeMembership?.salons) {
      const pendingSalon = get().session?.user?.user_metadata?.pending_salon_name;
      if (typeof pendingSalon === "string" && pendingSalon.trim().length >= 2) {
        const { data: createdSalon, error: createErr } = await supabase.rpc("create_salon", {
          salon_name: pendingSalon.trim(),
        });
        if (!createErr && createdSalon) {
          void supabase.auth.updateUser({ data: { pending_salon_name: null } });
          const refreshed = await supabase
            .from("salon_users")
            .select("salon_id, role, is_active, granted_features, salons(*)")
            .eq("user_id", userId)
            .eq("is_active", true);
          const nextMemberships = (refreshed.data ?? []) as unknown as SalonMembership[];
          activeMembership =
            nextMemberships.find((m) => m.salons?.status === "active") ??
            nextMemberships[0] ??
            null;
        }
      }
    }

    if (!activeMembership?.salons) {
      appStore.setActiveSalon(null, null, { allowedFeatures: null, accessMode: null });
      set({ workspaceReady: true });
      return "/(app)/(tabs)/billing";
    }

    const role = activeMembership.role as SalonRole;
    const isOwner = role === "salon_owner";
    const features = isOwner
      ? null
      : ((activeMembership.granted_features && activeMembership.granted_features.length > 0
          ? activeMembership.granted_features
          : ["billing"]) as AppFeatureKey[]);

    appStore.setActiveSalon(activeMembership.salons as Salon, role, {
      allowedFeatures: features,
      accessMode: isOwner ? "owner" : "employee",
    });
    set({ workspaceReady: true });

    if (isOwner) return "/(app)/(tabs)/dashboard";
    return getFirstAllowedRoute(features);
  },

  signInWithEmail: async (email, password) => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      return { error: "Enter email and password" };
    }
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });
    if (error || !data.session) {
      const msg = error?.message ?? "Sign in failed";
      set({ error: msg });
      return { error: msg };
    }
    set({ session: data.session, error: null });
    const route = await get().hydrateWorkspace(data.session.user.id);
    return { error: null, route };
  },

  signUpSalonOwner: async ({ fullName, salonName, phone = "", email, password }) => {
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = fullName.trim();
    const cleanSalon = salonName.trim();
    const cleanPhone = phone.trim();

    if (cleanSalon.length < 2) return { error: "Enter a salon name" };
    if (cleanName.length < 2) return { error: "Enter your full name" };
    if (!cleanEmail || !password) return { error: "Enter email and password" };
    if (password.length < 8) return { error: "Use at least 8 characters for password" };

    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        data: {
          full_name: cleanName,
          phone: cleanPhone,
          pending_salon_name: cleanSalon,
        },
      },
    });
    if (error) {
      set({ error: error.message });
      return { error: error.message };
    }
    if (!data.session) {
      set({ error: null });
      return { error: null, needsEmailConfirmation: true };
    }

    set({ session: data.session, error: null });
    if (cleanPhone || cleanName) {
      await supabase
        .from("profiles")
        .update({ full_name: cleanName, phone: cleanPhone })
        .eq("id", data.session.user.id);
    }

    const { error: salonErr } = await supabase.rpc("create_salon", {
      salon_name: cleanSalon,
    });
    if (salonErr) {
      const msg = salonErr.message || "Account created, but could not create salon";
      set({ error: msg });
      return { error: msg };
    }

    void supabase.auth.updateUser({ data: { pending_salon_name: null } });
    const route = await get().hydrateWorkspace(data.session.user.id);
    return { error: null, route };
  },

  signInStaffWithId: async (loginId, password) => {
    const cleanId = loginId.trim().toLowerCase();
    if (!cleanId || !password) {
      return { error: "Enter User ID and password" };
    }
    const { data: fnData, error: fnError } = await supabase.functions.invoke("staff-login", {
      body: { login_id: cleanId, password },
    });
    const tokens = fnData as { access_token?: string; refresh_token?: string; error?: string } | null;
    if (fnError || !tokens?.access_token || !tokens?.refresh_token) {
      const msg = tokens?.error || "Invalid User ID or password";
      set({ error: msg });
      return { error: msg };
    }

    const { data, error } = await supabase.auth.setSession({
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
    });
    if (error || !data.session) {
      set({ error: error?.message ?? "Invalid User ID or password" });
      return { error: "Invalid User ID or password" };
    }
    set({ session: data.session, error: null });
    const route = await get().hydrateWorkspace(data.session.user.id);
    return { error: null, route };
  },

  signOut: async () => {
    try {
      await supabase.auth.signOut({ scope: "local" });
    } catch {
      // Ignore network/403 errors during local sign-out
    } finally {
      clearWorkspaceState();
      set({ session: null, workspaceReady: true, error: null });
    }
  },
}));
