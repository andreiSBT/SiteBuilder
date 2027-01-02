/** Chrome and Edge hand this over when the app could be installed. Nobody else does. */
type Offer = Event & { prompt: () => Promise<{ outcome: "accepted" | "dismissed" }> };

/** "yes" can be done from a button, "how" only from the browser's own menu. */
export type Installing = "installed" | "yes" | "how";

let offer: Offer | null = null;
let done = false;
const told = new Set<() => void>();
const tell = () => told.forEach((fn) => fn());

// Listened for from the start: it's only said once, and can come before anything is drawn.
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    // Chrome would put up a bar of its own.
    e.preventDefault();
    offer = e as Offer;
    tell();
  });
  window.addEventListener("appinstalled", () => {
    offer = null;
    done = true;
    tell();
  });
}

export function watchInstall(fn: () => void) {
  told.add(fn);
  return () => {
    told.delete(fn);
  };
}

export function installing(): Installing {
  const alone =
    window.matchMedia("(display-mode: standalone)").matches ||
    // The iPhone's own way of saying it.
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return done || alone ? "installed" : offer ? "yes" : "how";
}

/** Ask the browser to install it. Each offer can only be used once. */
export async function install() {
  const using = offer;
  offer = null;
  await using?.prompt();
  tell();
}

/** An iPad says it's a Mac, but no Mac has a touchscreen. */
export const onApple = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** What opens the app with no internet. In development it would only hide changes. */
export function keepForOffline() {
  if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
}
