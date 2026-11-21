import { create } from "zustand";
import { endOfMonth, endOfWeek, format, startOfMonth, startOfWeek } from "date-fns";

export type Preset = "day" | "week" | "month" | "custom";

export function iso(d: Date) {
  return format(d, "yyyy-MM-dd");
}

export function todayISO() {
  return iso(new Date());
}

export function resolveRange(preset: Preset, from: string, to: string) {
  const now = new Date();
  if (preset === "day") return { from: iso(now), to: iso(now) };
  if (preset === "week") {
    return {
      from: iso(startOfWeek(now, { weekStartsOn: 1 })),
      to: iso(endOfWeek(now, { weekStartsOn: 1 })),
    };
  }
  if (preset === "month") return { from: iso(startOfMonth(now)), to: iso(endOfMonth(now)) };
  return { from, to: to < from ? from : to };
}

type PeriodState = {
  preset: Preset;
  from: string;
  to: string;
  setPreset: (preset: Preset) => void;
  setCustom: (from: string, to: string) => void;
};

export const usePeriod = create<PeriodState>((set) => ({
  preset: "month",
  from: iso(startOfMonth(new Date())),
  to: iso(endOfMonth(new Date())),
  setPreset: (preset) => set({ preset }),
  setCustom: (from, to) => set({ preset: "custom", from, to }),
}));
