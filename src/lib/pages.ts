import { uniqueSlug } from "./site";
import type { Block, Site } from "./types";

/** Point every button and link in a props tree somewhere else, for when a page's address changes. */
function rewriteLinks(value: unknown, from: string, to: string): unknown {
  // A button holds the address by itself; a link in some words has it in a tag.
  if (typeof value === "string") return value === from ? to : value.split(`href="${from}"`).join(`href="${to}"`);
  if (Array.isArray(value)) return value.map((v) => rewriteLinks(v, from, to));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, rewriteLinks(v, from, to)]));
  }
  return value;
}

/** Its address goes with its name, and whatever links to it follows. */
export function renamePage(site: Site, id: string, name: string): Site {
  const trimmed = name.trim();
  const current = site.pages.find((p) => p.id === id);
  if (!current || !trimmed) return site;
  const slug = uniqueSlug(trimmed, site.pages, id);
  const pages = site.pages.map((p) => (p.id === id ? { ...p, name: trimmed, slug } : p));
  if (slug === current.slug) return { ...site, pages };
  return {
    ...site,
    pages: pages.map((p) => ({
      ...p,
      blocks: p.blocks.map((b) => ({ ...b, props: rewriteLinks(b.props, `#${current.slug}`, `#${slug}`) as Block["props"] })),
    })),
  };
}

/** The same site if it's the only page: there has to be one. */
export const withoutPage = (site: Site, id: string): Site =>
  site.pages.length > 1 && site.pages.some((p) => p.id === id) ? { ...site, pages: site.pages.filter((p) => p.id !== id) } : site;
