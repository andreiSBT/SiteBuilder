import { BLOCKS, DEFAULT_THEME, cleanTheme } from "./blocks";
import type { Block, Page, Site } from "./types";

/**
 * Pull the project back out of a finished .html page, if it has one.
 * Returns null for a plain HTML file that wasn't made here.
 */
export function projectFromHtml(html: string): unknown | null {
  const match = html.match(
    /<script type="application\/json" id="sitebuilder-project">([\s\S]*?)<\/script>/
  );
  if (!match) return null;
  try {
    // JSON.parse turns the escaped \u003c back into "<" on its own.
    return JSON.parse(match[1]);
  } catch {
    return null;
  }
}

/** An inbox's id. It ends up inside a script in the page, so nothing else will do. */
export const VALID_INBOX = /^[0-9a-f]{20}$/;

/** Does this block send its owner something? A contact form does, and stars that are pressed on the page. */
export const reachesOwner = (block: Block) => block.type === "form" || (block.type === "review" && block.props.rate === "yes");

export function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "page"
  );
}

/** A slug that isn't already taken by another page. */
export function uniqueSlug(name: string, pages: Page[], ignoreId?: string): string {
  const base = slugify(name);
  const taken = new Set(pages.filter((p) => p.id !== ignoreId).map((p) => p.slug));
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

export function newId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

const pinned = (block: Block) => block.type === "footer" && block.props?.place === "bottom";

/** How many blocks sit above a footer that's kept at the bottom. */
export const aboveFooter = (blocks: Block[]) => blocks.filter((b) => !pinned(b)).length;

/**
 * A footer set to stay at the bottom is always the last thing on its page, so a
 * block put after it goes above it instead. Gives back the same site when there
 * was nothing to move, which is how undo tells that nothing happened.
 */
export function keepFootersLast(site: Site): Site {
  let moved = false;
  const pages = site.pages.map((page) => {
    const at = page.blocks.findIndex(pinned);
    if (at === -1 || page.blocks.slice(at).every(pinned)) return page;
    moved = true;
    return {
      ...page,
      blocks: [...page.blocks.filter((b) => !pinned(b)), ...page.blocks.filter(pinned)],
    };
  });
  return moved ? { ...site, pages } : site;
}

export function newPage(name: string, pages: Page[], blocks: Block[] = []): Page {
  return { id: newId("page"), name, slug: uniqueSlug(name, pages), blocks };
}

export function emptySite(): Site {
  return {
    title: "My New Site",
    theme: { ...DEFAULT_THEME },
    nav: true,
    pages: [{ id: newId("page"), name: "Home", slug: "home", blocks: [] }],
  };
}

/** Off unless they're on, so an old project comes through unchanged. */
const SWITCHES = ["unlisted", "navScrolls", "newTabs", "logoName", "logoHidden", "nameHidden"] as const;

/** English first: it's what a site without a language says it is. */
export const LANGUAGES = [
  { value: "en", label: "English" },
  { value: "ar", label: "العربية" },
  { value: "zh", label: "中文" },
  { value: "cs", label: "Čeština" },
  { value: "da", label: "Dansk" },
  { value: "de", label: "Deutsch" },
  { value: "el", label: "Ελληνικά" },
  { value: "es", label: "Español" },
  { value: "fr", label: "Français" },
  { value: "hi", label: "हिन्दी" },
  { value: "hu", label: "Magyar" },
  { value: "it", label: "Italiano" },
  { value: "ja", label: "日本語" },
  { value: "nl", label: "Nederlands" },
  { value: "pl", label: "Polski" },
  { value: "pt", label: "Português" },
  { value: "ro", label: "Română" },
  { value: "sv", label: "Svenska" },
  { value: "tr", label: "Türkçe" },
  { value: "uk", label: "Українська" },
];

/**
 * Solid enough to work with. A type this version has never heard of still counts:
 * it isn't drawn, but dropping it would lose somebody's work.
 */
const isBlock = (b: Block) =>
  !!b && typeof b.id === "string" && typeof b.type === "string" && !!b.props && typeof b.props === "object";

/**
 * A review block from when all it could do was link somewhere. It carries on doing that,
 * with the words it would need if somebody switches the stars on.
 *
 * Unless none of its places was ever given an address. Then the stars are a picture of
 * stars, and whoever presses them thinks they're broken, so they rate on the page instead.
 */
const withRate = (old: Block): Block => {
  const block = withWords(old);
  if (block.type !== "review" || block.props.rate !== "no") return block;
  const links = Array.isArray(block.props.links) ? (block.props.links as { href?: unknown }[]) : [];
  if (links.some((l) => typeof l?.href === "string" && !["", "#"].includes(l.href.trim()))) return block;
  return { ...block, props: { ...block.props, rate: "yes", average: "yes", links: [] } };
};

const withWords = (block: Block): Block => {
  if (block.type !== "review") return block;
  const words = BLOCKS.review.defaults();
  if (!("rate" in block.props)) return { ...block, props: { ...words, rate: "no", average: "no", comments: "no", ...block.props } };
  // From when the stars could do less. What's new stays off: people were told nobody would see what they wrote.
  return "comments" in block.props && "emailLabel" in block.props ? block : { ...block, props: { ...words, average: "no", comments: "no", ...block.props } };
};

const rates = (site: Site, key: "average" | "comments") =>
  site.pages.some((p) => p.blocks.some((b) => b.type === "review" && b.props.rate === "yes" && b.props[key] === "yes"));

/** Does this site tell visitors its average? The server asks too, so that "only you see it" is true. */
export const showsAverage = (site: Site) => rates(site, "average");
/** And the same for comments. */
export const showsComments = (site: Site) => rates(site, "comments");

/**
 * Accept anything that was ever written to localStorage or a project file and
 * return a valid Site. Sites saved before pages existed had a top-level
 * `blocks` array; those become a single "Home" page.
 */
export function migrate(raw: unknown): Site {
  const base = emptySite();
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Record<string, unknown>;

  const theme = cleanTheme(r.theme);
  const title = typeof r.title === "string" ? r.title : base.title;
  const nav = typeof r.nav === "boolean" ? r.nav : true;
  // Where it's been published before, if anywhere.
  const published =
    r.published && typeof r.published === "object"
      ? (Object.fromEntries(
          Object.entries(r.published).filter(([, record]) => /^https?:\/\//i.test(record?.url))
        ) as Site["published"])
      : undefined;

  // Left off entirely when missing, so an old project comes through unchanged.
  const about: Pick<
    Site,
    "description" | "shareImage" | "icon" | "logo" | "logoHeight" | "night" | "inbox" | "lang" | (typeof SWITCHES)[number]
  > = {};
  if (LANGUAGES.some((l) => l.value === r.lang)) about.lang = r.lang as string;
  if (r.night === true || r.night === "button" || r.night === "always") about.night = r.night;
  for (const key of SWITCHES) if (r[key] === true) about[key] = true;
  if (typeof r.logoHeight === "number") about.logoHeight = r.logoHeight;
  if (typeof r.inbox === "string" && VALID_INBOX.test(r.inbox)) about.inbox = r.inbox;
  for (const key of ["description", "shareImage", "icon", "logo"] as const) {
    if (typeof r[key] === "string") about[key] = r[key];
  }

  if (Array.isArray(r.pages) && r.pages.length > 0) {
    const pages = (r.pages as Page[]).map((p, i) => ({
      id: typeof p?.id === "string" ? p.id : newId("page"),
      name: typeof p?.name === "string" ? p.name : `Page ${i + 1}`,
      // Made again if it isn't one of ours: it goes into a script in the page.
      slug:
        typeof p?.slug === "string" && /^[a-z0-9-]+$/.test(p.slug)
          ? p.slug
          : slugify(String(p?.slug || p?.name || `page-${i + 1}`)),
      blocks: Array.isArray(p?.blocks) ? p.blocks.filter(isBlock).map(withRate) : [],
    }));
    return keepFootersLast({ title, theme, nav, published, ...about, pages });
  }

  if (Array.isArray(r.blocks)) {
    return {
      title,
      theme,
      nav,
      published,
      ...about,
      pages: [{ id: newId("page"), name: "Home", slug: "home", blocks: (r.blocks as Block[]).filter(isBlock).map(withRate) }],
    };
  }

  return { ...base, title, theme, nav, published, ...about };
}
