export type BlockType =
  | "hero"
  | "heading"
  | "text"
  | "image"
  | "split"
  | "button"
  | "features"
  | "gallery"
  | "prices"
  | "faq"
  | "review"
  | "video"
  | "form"
  | "spacer"
  | "footer";

export type BlockProps = Record<string, unknown>;

export type Block = {
  id: string;
  type: BlockType;
  props: BlockProps;
};

export type Theme = {
  accent: string;
  bg: string;
  text: string;
  muted: string;
  font: string;
  /** "" means headings use the same font as everything else. */
  headingFont: string;
  maxWidth: number;
  radius: number;
  /** How much air every block leaves around itself, in px. */
  spacing: number;
  /** Multiplier on the body line height, x100 — 160 is the old fixed 1.6. */
  lineHeight: number;
};

export type Page = {
  id: string;
  name: string;
  /** Used as the URL hash: #about, #contact … */
  slug: string;
  blocks: Block[];
};

/** Where a site has been put online before, so the link isn't lost. */
export type PublishedRecord = {
  /** What the project or repository is called there. */
  name?: string;
  url: string;
  repoUrl?: string;
  /** Set for sites hosted here, so they can be updated in place. */
  id?: string;
  at: number;
  /** Taken down. Kept so that publishing again goes back to the same link. */
  down?: boolean;
  /** It has a password. What it is isn't kept anywhere, here least of all. */
  locked?: boolean;
};

export type Site = {
  title: string;
  theme: Theme;
  /** Show the auto-generated navigation bar (only meaningful with 2+ pages). */
  nav: boolean;
  /** Keyed by host: "vercel", "github". Travels with the project. */
  published?: Record<string, PublishedRecord>;
  pages: Page[];
  /** For search results and link previews. Empty means "work it out from the page". */
  description?: string;
  shareImage?: string;
  /** Where the contact form sends to: the id of an inbox in somebody's account. */
  inbox?: string;
  /** A picture at the top of every page, in place of the name. */
  logo?: string;
  /** How tall it is, in px. */
  logoHeight?: number;
  /** Not on the pages: only in the browser tab. */
  logoHidden?: boolean;
  /** Without a logo on the pages, leave the name out of the menu too. */
  nameHidden?: boolean;
  /** Keep the name as well, next to the logo. */
  logoName?: boolean;
  /** An emoji for the browser tab. Without one, it's the logo. */
  icon?: string;
  /** What it's written in, as in <html lang>. English if missing. */
  lang?: string;
  /** Search engines are asked to leave it out. */
  unlisted?: boolean;
  /** The menu scrolls away with the page, instead of staying in view. */
  navScrolls?: boolean;
  /**
   * Dark colours: `true` for visitors whose device is set to dark, "button" to let
   * them switch, "always" for everybody. True came first, and is in old projects.
   */
  night?: true | "button" | "always";
  /** Links to other sites open in a new tab. */
  newTabs?: boolean;
};

/** `when` hides a field until another one makes it mean something. */
export type Field = FieldKind & { when?: { key: string; is: string } | { key: string; not: string } };

type FieldKind =
  | { key: string; label: string; type: "text" | "textarea" | "link" }
  | { key: string; label: string; type: "color"; /** Shown when it was never set. */ usual?: string }
  // A picture: uploaded, or an address typed by hand.
  | { key: string; label: string; type: "image" }
  // Text that can carry inline formatting: bold, colour, size, font.
  | { key: string; label: string; type: "rich" }
  // A link to one of this site's pages, or a URL typed by hand.
  | { key: string; label: string; type: "pagelink" }
  | { key: string; label: string; type: "select"; options: { value: string; label: string }[] }
  | { key: string; label: string; type: "number"; min?: number; max?: number; step?: number; /** Shown when it was never set. */ usual?: number }
  | {
      key: string;
      label: string;
      type: "list";
      addLabel: string;
      itemFields: Field[];
      newItem: () => Record<string, unknown>;
    };

/** Extra instructions for a render — currently only "mark the editable text". */
export type RenderOpts = { edit?: boolean };

export type BlockDef = {
  type: BlockType;
  name: string;
  icon: string;
  description: string;
  fields: Field[];
  defaults: () => BlockProps;
  toHtml: (props: BlockProps, theme: Theme, opts?: RenderOpts) => string;
};
