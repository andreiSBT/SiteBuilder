/** How somebody likes the app itself. Kept in this browser, and never in a site. */
export type Prefs = {
  look: "auto" | "light" | "dark";
  /** What opening the app shows: the site from last time, or all of them. */
  start: "last" | "home";
  /** Save a new site as soon as it's changed, without Save being pressed. */
  autosave: boolean;
  confirmDelete: boolean;
  /** Ask before following a link that leaves the site being edited. */
  askLinks: boolean;
};

export const DEFAULT_PREFS: Prefs = {
  look: "auto",
  start: "last",
  autosave: false,
  confirmDelete: false,
  askLinks: true,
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
    if (given.start === "home") known.start = "home";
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

/**
 * Picks light or dark before anything is painted. As words, because it goes in
 * the page's head: by the time React runs, a white screen has already flashed.
 */
export const LOOK_SCRIPT = `(function(){var l;try{l=JSON.parse(localStorage.getItem("${KEY}")||"{}").look}catch(e){}
document.documentElement.dataset.look=l==="dark"||(l!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches)?"dark":"light"})()`;
