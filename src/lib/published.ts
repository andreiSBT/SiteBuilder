import type { PublishedRecord, Site } from "./types";

/**
 * Where a site is on the internet.
 *
 * One link at a time: the one here, "live", or one on a host of its owner's.
 * The one here is marked as down when it goes rather than forgotten, so that
 * publishing here again brings back a link people already have. Both can be up
 * for sites from before this was so, or if taking the old one down failed.
 */
export type Address = {
  own: { host: string; record: PublishedRecord } | null;
  live: PublishedRecord | null;
  /** The one to show, and to say "Published" for. */
  main: PublishedRecord | null;
};

export function addressOf(site: Site): Address {
  const [newest] = Object.entries(site.published ?? {})
    .filter(([host]) => host !== "live")
    .sort((a, b) => b[1].at - a[1].at);
  const own = newest ? { host: newest[0], record: newest[1] } : null;
  const record = site.published?.live;
  const live = record && !record.down ? record : null;
  return { own, live, main: own?.record ?? live };
}

/** A new link takes the last one's place. */
export function publishedTo(site: Site, host: string, record: PublishedRecord): Site {
  const { live } = site.published ?? {};
  return {
    ...site,
    published: host === "live" ? { live: record } : { ...(live && { live }), [host]: record },
  };
}

export function noLongerAt(site: Site, host: string): Site {
  const { live } = site.published ?? {};
  if (host === "live") {
    return live ? { ...site, published: { ...site.published, live: { ...live, down: true } } } : site;
  }
  return { ...site, published: live ? { live } : undefined };
}
