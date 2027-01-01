"use client";

import { useCallback, useEffect, useState } from "react";
import type { Message } from "@/lib/inboxStore";

const EVERY = 60_000;
const NONE: Record<string, number> = {};
/** Keys to inboxes made before signing in. Kept apart from the site, which goes into files other people get. */
const LOOSE_KEY = "sitebuilder:inbox-keys:v1";

function readLoose(): Record<string, string> {
  try {
    const kept = JSON.parse(localStorage.getItem(LOOSE_KEY) ?? "{}");
    return kept && typeof kept === "object" ? kept : {};
  } catch {
    return {};
  }
}

/** Messages from contact forms, for whoever is signed in. */
export function useInbox(userId: string | null) {
  const [data, setData] = useState<{
    user: string;
    inboxes: string[];
    messages: Message[];
    unread: number;
    unreadIn: Record<string, number>;
  } | null>(null);

  const [loose, setLoose] = useState<Record<string, string>>({});
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoose(readLoose());
  }, []);

  const refresh = useCallback(async () => {
    if (!userId) return;
    try {
      // Made before signing in, so they're this person's now.
      const claims = Object.entries(readLoose()).map(([id, key]) => ({ id, key }));
      if (claims.length) {
        const claimed = await fetch("/api/inbox", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ claims }),
        });
        if (claimed.ok) {
          localStorage.removeItem(LOOSE_KEY);
          setLoose({});
        }
      }
      const response = await fetch("/api/messages");
      if (response.ok) setData({ user: userId, ...(await response.json()) });
    } catch {
      // No connection. What's here already is still worth showing.
    }
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    const look = () => {
      if (!document.hidden) refresh();
    };
    const first = window.setTimeout(look, 0);
    const timer = window.setInterval(look, EVERY);
    window.addEventListener("focus", look);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      window.removeEventListener("focus", look);
    };
  }, [userId, refresh]);

  /** Shown at once, then checked against what the server says. */
  const change = async (next: (messages: Message[]) => Message[], request: () => Promise<Response>) => {
    setData((d) => {
      if (!d) return d;
      const messages = next(d.messages);
      const unread = { ...d.unreadIn };
      for (const m of d.messages) if (!m.read) unread[m.inbox]--;
      for (const m of messages) if (!m.read) unread[m.inbox] = (unread[m.inbox] ?? 0) + 1;
      const total = Object.values(unread).reduce((sum, n) => sum + n, 0);
      return { ...d, messages, unreadIn: unread, unread: total };
    });
    const ok = await request().then((r) => r.ok, () => false);
    await refresh();
    return ok;
  };

  const setRead = (id: string, read: boolean) =>
    change(
      (all) => all.map((m) => (m.id === id ? { ...m, read } : m)),
      () =>
        fetch("/api/messages", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, read }),
        })
    );

  const setOnPage = (id: string, onPage: boolean) =>
    change(
      (all) => all.map((m) => (m.id === id ? { ...m, onPage } : m)),
      () =>
        fetch("/api/messages", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, onPage }),
        })
    );

  const remove = (id: string) =>
    change(
      (all) => all.filter((m) => m.id !== id),
      () => fetch(`/api/messages?id=${id}`, { method: "DELETE" })
    );

  /** A new inbox for a site, or null if it couldn't be made. */
  const create = useCallback(
    async (name: string): Promise<string | null> => {
      try {
        const response = await fetch("/api/inbox", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name }),
        });
        const made = response.ok ? await response.json() : null;
        if (typeof made?.id !== "string") return null;
        if (typeof made.key === "string") {
          const keys = { ...readLoose(), [made.id]: made.key };
          localStorage.setItem(LOOSE_KEY, JSON.stringify(keys));
          setLoose(keys);
        }
        await refresh();
        return made.id;
      } catch {
        return null;
      }
    },
    [refresh]
  );

  // Never one person's messages on another's screen.
  const mine = data && data.user === userId ? data : null;
  return {
    inboxes: mine?.inboxes ?? null,
    /** Made here before signing in, so nobody can read what's in them yet. */
    isLoose: (id?: string) => !!id && id in loose,
    messages: mine?.messages ?? [],
    unread: mine?.unread ?? 0,
    unreadIn: mine?.unreadIn ?? NONE,
    refresh,
    setRead,
    setOnPage,
    remove,
    create,
  };
}
