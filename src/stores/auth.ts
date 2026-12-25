import { Session } from "@supabase/supabase-js";
import { create } from "zustand";
import { supabase } from "@/lib/supabase";
import { useAppStore } from "@/stores/app";
import { getFirstAllowedRoute } from "@/lib/accessGrants";
import type { AppFeatureKey, Salon, SalonMembership, SalonRole } from "@/types/database";

type AuthState = {
  session: Session | null;
  ready: boolean;
  error: string | null;
  demoMode: boolean;
  setSession: (session: Session | null) => void;
  setDemoMode: (enabled: boolean) => void;
  bootstrap: () => Promise<void>;
  hydrateWorkspace: (userId: string) => Promise<string>;
  signInWithEmail: (email: string, password: string) => Promise<{ error: string | null; route?: string }>;
  signInStaffWithId: (
    loginId: string,
    password: string,
  ) => Promise<{ error: string | null; route?: string }>;
  signOut: () => Promise<void>;
};

let authListenerRegistered = false;

export const useAuthStore = create<AuthState>((set, get) => ({
  session: null,
  ready: false,
  error: null,
  demoMode: false,

  setSession: (session) => set({ session, error: null }),
  setDemoMode: (demoMode) => {
    if (demoMode) {
      useAppStore.getState().setAdminFlags({ isPlatformAdmin: false, isCompanyAdmin: false });
      useAppStore.getState().setActiveSalon(null, "salon_owner", { allowedFeatures: null, accessMode: "owner" });
    }
    set({ demoMode, ready: true, error: null });
  },

  bootstrap: async () => {
    try {
      const { data, error } = await supabase.auth.getSession();
      if (error) {
        set({ session: null, ready: true, error: error.message });
      } else {
        set({ session: data.session ?? null, ready: true, error: null });
        if (data.session?.user?.id) {
          void get().hydrateWorkspace(data.session.user.id);
        }
      }

      if (!authListenerRegistered) {
        authListenerRegistered = true;
        supabase.auth.onAuthStateChange((_event, nextSession) => {
          set({ session: nextSession ?? null, ready: true, error: null });
        });
      }
    } catch (err) {
      set({
        session: null,
        ready: true,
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
      const current = appStore.activeSalon;
      if (current && appStore.accessMode === "inspect") {
        return "/(app)/(tabs)/dashboard";
      }
      return "/(app)/admin";
    }

    const activeMembership =
      memberships.find((m) => m.salons?.status === "active") ?? memberships[0] ?? null;

    if (!activeMembership?.salons) {
      appStore.setActiveSalon(null, null, { allowedFeatures: null, accessMode: null });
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
    set({ session: data.session, demoMode: false, error: null });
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
    set({ session: data.session, demoMode: false, error: null });
    const route = await get().hydrateWorkspace(data.session.user.id);
    return { error: null, route };
  },

  signOut: async () => {
    try {
      await supabase.auth.signOut({ scope: "local" });
    } catch {
      // Ignore network/403 errors during local sign-out
    } finally {
      useAppStore.getState().setAdminFlags({ isPlatformAdmin: false, isCompanyAdmin: false });
      useAppStore.getState().setActiveSalon(null, null, { allowedFeatures: null, accessMode: null });
      set({ session: null, demoMode: false, error: null });
    }
  },
}));
