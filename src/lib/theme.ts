"use client";

// Theme state: system preference by default, explicit user override persisted
// to localStorage.theme. `resolved` is what's actually showing right now —
// client components that need concrete colors (charts) subscribe to it.

import { create } from "zustand";

export type ResolvedTheme = "light" | "dark";

function getResolved(): ResolvedTheme {
  if (typeof window === "undefined") return "light";
  const explicit = document.documentElement.dataset.theme;
  if (explicit === "light" || explicit === "dark") return explicit;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

interface ThemeState {
  resolved: ResolvedTheme;
  /** Re-read the DOM/media state (call once after hydration). */
  sync: () => void;
  toggle: () => void;
}

export const useTheme = create<ThemeState>((set) => ({
  resolved: "light",
  sync: () => set({ resolved: getResolved() }),
  toggle: () => {
    const next: ResolvedTheme = getResolved() === "dark" ? "light" : "dark";
    try {
      localStorage.theme = next;
    } catch {
      // private browsing — the choice just won't persist
    }
    document.documentElement.dataset.theme = next;
    set({ resolved: next });
  },
}));

/** Follow OS changes while the user hasn't made an explicit choice. */
export function watchSystemTheme(): () => void {
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  const onChange = () => {
    const explicit = document.documentElement.dataset.theme;
    if (explicit !== "light" && explicit !== "dark") useTheme.getState().sync();
  };
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}
