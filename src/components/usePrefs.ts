"use client";

import { useEffect, useSyncExternalStore } from "react";
import { DEFAULT_PREFS, readPrefs, watchPrefs, type Prefs } from "@/lib/prefs";

export const usePrefs = (): Prefs =>
  useSyncExternalStore(watchPrefs, readPrefs, () => DEFAULT_PREFS);

/** Keeps the app light or dark, following the computer if that's what's asked. */
export function useLook(look: Prefs["look"]) {
  useEffect(() => {
    const system = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      // Read again: the first render hasn't seen what's saved yet.
      const wanted = readPrefs().look;
      const dark = wanted === "dark" || (wanted === "auto" && system.matches);
      document.documentElement.dataset.look = dark ? "dark" : "light";
    };
    apply();
    system.addEventListener("change", apply);
    return () => system.removeEventListener("change", apply);
  }, [look]);
}
