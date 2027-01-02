"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { install, installing, keepForOffline, watchInstall } from "@/lib/install";

/** Installing the app: by the browser if it will, or else by being told how. */
export function useInstall() {
  const state = useSyncExternalStore(watchInstall, installing, () => "installed" as const);
  const [showInstall, setShowInstall] = useState(false);
  useEffect(keepForOffline, []);

  const askInstall = useCallback(() => {
    if (installing() === "yes") install();
    else setShowInstall(true);
  }, []);
  const hideInstall = useCallback(() => setShowInstall(false), []);

  return { canInstall: state !== "installed", askInstall, showInstall, hideInstall };
}
