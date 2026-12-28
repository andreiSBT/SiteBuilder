"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { syncProjects, type SyncChange } from "@/lib/cloudSync";

export type Account = { id: string; name: string; email: string };

/** Coming back to the tab checks for changes, but not on every flick past it. */
const AGAIN_AFTER = 30_000;

/** Who's signed in, and keeping their sites in step. */
export function useAccount(onChange: (change: SyncChange) => void, onDone: () => void) {
  // Whether there are accounts at all here, once we've been told.
  const [status, setStatus] = useState<"asking" | "offline" | "off" | "on">("asking");
  const [user, setUser] = useState<Account | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const running = useRef<Promise<boolean> | null>(null);
  const again = useRef(false);
  const last = useRef(0);
  // Always the latest, without a sync starting over whenever they change.
  const tell = useRef({ onChange, onDone });
  useEffect(() => {
    tell.current = { onChange, onDone };
  }, [onChange, onDone]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/account")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((data) => {
        if (cancelled) return;
        setStatus(data.available ? "on" : "off");
        setUser(data.user ?? null);
      })
      // No connection: the app still works, just without the account.
      .catch(() => {
        if (!cancelled) setStatus("offline");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const userId = user?.id ?? null;

  /** One at a time; asking during one means another straight after it. */
  const sync = useCallback((): Promise<boolean> => {
    if (!userId) return Promise.resolve(false);
    if (running.current) {
      again.current = true;
      return running.current;
    }
    const run = async () => {
      try {
        do {
          again.current = false;
          await syncProjects(userId, (change) => tell.current.onChange(change));
        } while (again.current);
        setSyncError(null);
        return true;
      } catch (e) {
        setSyncError(e instanceof Error ? e.message : "Couldn't reach your account.");
        return false;
      } finally {
        running.current = null;
        last.current = Date.now();
        tell.current.onDone();
      }
    };
    running.current = run();
    return running.current;
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    sync();
    const onFocus = () => {
      if (Date.now() - last.current > AGAIN_AFTER) sync();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [userId, sync]);

  /** Off to Google and back. Returns false if it couldn't even start. */
  const signIn = useCallback(async (): Promise<boolean> => {
    try {
      const response = await fetch("/api/auth/sign-in/social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: "google", callbackURL: "/", errorCallbackURL: "/" }),
      });
      const data = await response.json();
      if (!response.ok || typeof data?.url !== "string") return false;
      window.location.href = data.url;
      return true;
    } catch {
      return false;
    }
  }, []);

  const signOut = useCallback(async (): Promise<boolean> => {
    try {
      const response = await fetch("/api/auth/sign-out", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      return response.ok;
    } catch {
      return false;
    }
  }, []);

  return { available: status === "on", status, user, syncError, sync, signIn, signOut };
}
