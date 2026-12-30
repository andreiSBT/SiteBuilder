"use client";

import { useCallback, useState } from "react";
import { record, redo, startHistory, undo, type History } from "@/lib/history";
import type { Site } from "@/lib/types";

/** `useState` for the site, except that it remembers. */
export function useHistory(initial: () => Site) {
  const [history, setHistory] = useState<History>(() => startHistory(initial()));

  const setSite = useCallback((next: Site | ((current: Site) => Site)) => {
    const now = Date.now();
    setHistory((h) => record(h, typeof next === "function" ? next(h.site) : next, now));
  }, []);

  /** Open a different site. Undo must never reach back into the last one. */
  // Goes up each time a different site is opened, for whatever should start afresh.
  const [opened, setOpened] = useState(0);
  const openSite = useCallback((site: Site) => {
    setHistory(startHistory(site));
    setOpened((n) => n + 1);
  }, []);

  /**
   * The same site, with somebody else's changes in it. Undo starts afresh, as going
   * back to before they arrived would take them out again for everybody.
   */
  const followSite = useCallback((site: Site) => setHistory(startHistory(site)), []);

  return {
    site: history.site,
    setSite,
    followSite,
    openSite, opened,
    undoTo: history.past.at(-1) ?? null,
    redoTo: history.future[0] ?? null,
    stepBack: useCallback(() => setHistory(undo), []),
    stepForward: useCallback(() => setHistory(redo), []),
  };
}
