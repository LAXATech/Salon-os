import { Session } from "@supabase/supabase-js";
import { create } from "zustand";

type AuthState = {
  session: Session | null;
  ready: boolean;
  error: string | null;
  setSession: (session: Session | null) => void;
  bootstrap: () => Promise<void>;
};

// Authentication is disabled on the client; keep the store shape for downstream callers.
export const useAuthStore = create<AuthState>(() => ({
  session: null,
  ready: true,
  error: null,
  setSession: () => {},
  bootstrap: async () => {},
}));
