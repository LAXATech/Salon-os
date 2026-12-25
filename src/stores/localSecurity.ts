import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import type { SecurityScanReport, SecuritySchedule } from "@/lib/security/types";

// Keep Metro on Zustand's CommonJS entry; its ESM middleware leaves import.meta.env in web dev bundles.
const zustandMiddleware: typeof import("zustand/middleware") = require("zustand/middleware");
const { createJSONStorage, persist } = zustandMiddleware;

const MAX_STORED_SCANS = 25;

interface LocalSecurityState {
  scans: SecurityScanReport[];
  schedules: SecuritySchedule[];
  addScan: (report: SecurityScanReport) => void;
  addSchedule: (input: Omit<SecuritySchedule, "id" | "createdAt">) => SecuritySchedule;
  toggleSchedule: (id: string) => void;
  removeSchedule: (id: string) => void;
  clearScans: () => void;
}

export const useLocalSecurityStore = create<LocalSecurityState>()(
  persist(
    (set) => ({
      scans: [],
      schedules: [],

      addScan: (report) =>
        set((state) => ({
          scans: [report, ...state.scans.filter((s) => s.id !== report.id)].slice(0, MAX_STORED_SCANS),
        })),

      addSchedule: (input) => {
        const created: SecuritySchedule = {
          ...input,
          id: `sched-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
          createdAt: new Date().toISOString(),
        };
        set((state) => ({ schedules: [created, ...state.schedules] }));
        return created;
      },

      toggleSchedule: (id) =>
        set((state) => ({
          schedules: state.schedules.map((sc) => (sc.id === id ? { ...sc, enabled: !sc.enabled } : sc)),
        })),

      removeSchedule: (id) =>
        set((state) => ({ schedules: state.schedules.filter((sc) => sc.id !== id) })),

      clearScans: () => set({ scans: [] }),
    }),
    {
      name: "premium-salon-os-local-security",
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);
