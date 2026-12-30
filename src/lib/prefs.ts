import type { PlanId } from "./plans";

/** How somebody likes the app itself. Kept in this browser, and never in a site. */
export type Prefs = {
  look: "auto" | "light" | "dark";
  /** What the address by itself shows: the home page, or the last site. */
  opens: "home" | "last";
  /** Save every change as it's made. Off, a saved site waits for Save. */
  autosave: boolean;
  confirmDelete: boolean;
  /** Ask before following a link that leaves the site being edited. */
  askLinks: boolean;
  /** Which plan they've picked. Nothing is charged for one yet. */
  plan: PlanId;
};

export const DEFAULT_PREFS: Prefs = {
  look: "auto",
  opens: "home",
  autosave: true,
  confirmDelete: false,
  askLinks: true,
  plan: "free",
};

const KEY = "sitebuilder:prefs:v1";
const CHANGED = "sitebuilder:prefs";

let seen: string | null = null;
let known: Prefs = DEFAULT_PREFS;

/** The same object until something changes, which React relies on. */
export function readPrefs(): Prefs {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    // Storage is off, so it's the defaults.
  }
  if (raw === seen) return known;
  seen = raw;
  known = { ...DEFAULT_PREFS };
  try {
    const given = JSON.parse(raw ?? "{}") ?? {};
    if (given.look === "light" || given.look === "dark") known.look = given.look;
    if (given.plan === "plus" || given.plan === "studio") known.plan = given.plan;
    if (given.opens === "last") known.opens = "last";
    for (const key of ["autosave", "confirmDelete", "askLinks"] as const) {
      if (typeof given[key] === "boolean") known[key] = given[key];
    }
  } catch {
    // Not ours, or half written.
  }
  return known;
}

export function writePrefs(patch: Partial<Prefs>) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...readPrefs(), ...patch }));
  } catch {
    // It can't be remembered here.
  }
  window.dispatchEvent(new Event(CHANGED));
}

/** Told about changes made here, and in the app's other tabs. */
export function watchPrefs(tell: () => void) {
  window.addEventListener(CHANGED, tell);
  window.addEventListener("storage", tell);
  return () => {
    window.removeEventListener(CHANGED, tell);
    window.removeEventListener("storage", tell);
  };
}

/** Where the open site is kept, and the address of the editor. */
export const SITE_KEY = "sitebuilder:site:v1";
export const EDIT_HASH = "#edit";

/**
 * Picks light or dark before anything is painted, and hides the home page (which
 * is what the server sends) from someone going straight to the editor. As words, because it goes in
 * the page's head: by the time React runs, a white screen has already flashed.
 */
export const LOOK_SCRIPT = `(function(){var p={},l;try{p=JSON.parse(localStorage.getItem("${KEY}")||"{}")||{};
if((location.hash==="${EDIT_HASH}"||p.opens==="last")&&localStorage.getItem("${SITE_KEY}"))document.documentElement.dataset.at="edit"}catch(e){}l=p.look;
document.documentElement.dataset.look=l==="dark"||(l!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches)?"dark":"light"})()`;
