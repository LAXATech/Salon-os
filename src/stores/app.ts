import { create } from "zustand";
import { AppFeatureKey, Salon, SalonRole } from "@/types/database";

export type Language = "en" | "ta";
export type AccessMode = "owner" | "employee" | "inspect" | null;

export interface ToastMessage {
  id: string;
  type: "success" | "error" | "info";
  text: string;
}

interface AppState {
  activeSalon: Salon | null;
  activeRole: SalonRole | null;
  allowedFeatures: AppFeatureKey[] | null;
  accessMode: AccessMode;
  inspectReadOnly: boolean;
  isPlatformAdmin: boolean;
  isCompanyAdmin: boolean;
  language: Language;
  toast: ToastMessage | null;
  setActiveSalon: (
    salon: Salon | null,
    role: SalonRole | null,
    options?: {
      allowedFeatures?: AppFeatureKey[] | null;
      accessMode?: AccessMode;
      inspectReadOnly?: boolean;
    },
  ) => void;
  setInspectReadOnly: (readOnly: boolean) => void;
  setAdminFlags: (flags: { isPlatformAdmin: boolean; isCompanyAdmin: boolean }) => void;
  setLanguage: (lang: Language) => void;
  showToast: (type: ToastMessage["type"], text: string) => void;
  clearToast: () => void;
}

export const useAppStore = create<AppState>((set) => ({
  activeSalon: null,
  activeRole: null,
  allowedFeatures: null,
  accessMode: null,
  inspectReadOnly: false,
  isPlatformAdmin: false,
  isCompanyAdmin: false,
  language: "en",
  toast: null,
  setActiveSalon: (activeSalon, activeRole, options) =>
    set({
      activeSalon,
      activeRole,
      allowedFeatures: options?.allowedFeatures ?? null,
      accessMode: options?.accessMode ?? (activeSalon ? "owner" : null),
      inspectReadOnly: options?.inspectReadOnly ?? options?.accessMode === "inspect",
    }),
  setInspectReadOnly: (inspectReadOnly) => set({ inspectReadOnly }),
  setAdminFlags: ({ isPlatformAdmin, isCompanyAdmin }) => set({ isPlatformAdmin, isCompanyAdmin }),
  setLanguage: (language) => set({ language }),
  showToast: (type, text) => {
    const id = String(Date.now());
    set({ toast: { id, type, text } });
    setTimeout(() => {
      set((state) => (state.toast?.id === id ? { toast: null } : state));
    }, 3500);
  },
  clearToast: () => set({ toast: null }),
}));
