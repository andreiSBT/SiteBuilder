import type { BlockProps, Field, Theme } from "./types";

/**
 * What's behind a block, from one side of the screen to the other.
 *
 * Every block used to sit on the same page colour in the same column, so every
 * site had the same outline however good its words were. A band is a colour or a
 * picture behind one block, or behind several that share it.
 */
export const BACK_FIELDS: Field[] = [
  {
    key: "back",
    label: "Behind this block",
    type: "select",
    options: [
      // First, because the panel shows the first one for a block without this.
      { value: "none", label: "Just the page" },
      { value: "same", label: "Same as the block above" },
      { value: "soft", label: "A hint of the accent colour" },
      { value: "accent", label: "The accent colour" },
      { value: "swap", label: "Page and text colours swapped" },
      { value: "own", label: "Your own colour" },
      { value: "photo", label: "A picture" },
    ],
  },
  { key: "backColor", label: "Colour behind it", type: "color", usual: "#17324d", when: { key: "back", is: "own" } },
  { key: "backPhoto", label: "Picture behind it", type: "image", when: { key: "back", is: "photo" } },
  { key: "backShade", label: "How dark the picture goes (%)", type: "number", min: 0, max: 90, step: 5, usual: 45, when: { key: "back", is: "photo" } },
  {
    key: "backPlace",
    label: "Part of the picture to keep",
    type: "select",
    options: [
      { value: "middle", label: "The middle" },
      { value: "top", label: "The top" },
      { value: "bottom", label: "The bottom" },
    ],
    when: { key: "back", is: "photo" },
  },
];

export const BACK_KEYS = new Set(BACK_FIELDS.map((f) => f.key));

type Rgb = [number, number, number];

function rgb(color: string): Rgb | null {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim())?.[1];
  if (!hex) return null;
  const parts = hex.length === 3 ? [...hex].map((c) => c + c) : hex.match(/../g)!;
  return parts.map((part) => parseInt(part, 16)) as Rgb;
}

function light([r, g, b]: Rgb): number {
  const [x, y, z] = [r, g, b].map((n) => (n / 255 <= 0.04045 ? n / 255 / 12.92 : ((n / 255 + 0.055) / 1.055) ** 2.4));
  return x * 0.2126 + y * 0.7152 + z * 0.0722;
}

/** From 1, the same colour, to 21, black on white. 4.5 is what words need. Null if one isn't a hex colour. */
export function contrast(a: string, b: string): number | null {
  const [one, two] = [rgb(a), rgb(b)];
  if (!one || !two) return null;
  const [x, y] = [light(one), light(two)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

const towardsWhite = (color: string, share: number) => {
  const from = rgb(color);
  return from ? `#${from.map((n) => Math.round(n + (255 - n) * share).toString(16).padStart(2, "0")).join("")}` : color;
};

/** The first that can be read on it, or else the one that comes nearest. */
function readable(on: string, enough: number, choices: string[]): string {
  const scored = choices.map((color) => ({ color, by: contrast(color, on) ?? 0 }));
  return (scored.find((c) => c.by >= enough) ?? scored.reduce((best, c) => (c.by > best.by ? c : best))).color;
}

export type Band = {
  kind: string;
  /** Colours for everything in it. All of them hex or straight from a clean theme. */
  style: string;
  photo?: { src: unknown; place: string; shade: number };
};

const KINDS = ["soft", "accent", "swap", "own", "photo"];
/** What a picture is taken to be until it arrives, and what its words are chosen for. */
const UNDER_PHOTO = "#14181d";

/** From 0 to 0.9: how much of a picture is given up so that words can be read on it. */
export function photoShade(value: unknown): number {
  const shade = Number(value ?? 45);
  return Number.isFinite(shade) ? Math.min(90, Math.max(0, shade)) / 100 : 0.45;
}

/** Colours for words on a picture that isn't behind the whole block. */
export const ON_PHOTO = (theme: Theme) => (bandOf({ back: "photo" }, theme) as Band).style;

/** What a block asks to have behind it. Its theme has been through `cleanTheme()`. */
export function bandOf(props: BlockProps, theme: Theme): Band | "same" | null {
  const kind = String(props.back ?? "none");
  if (kind === "same") return "same";
  if (!KINDS.includes(kind)) return null;
  // Only a tint, so the page's own colours still work on it, by day and by night.
  if (kind === "soft") return { kind, style: "--band:color-mix(in srgb, var(--accent) 10%, var(--bg))" };

  const own = String(props.backColor ?? "");
  const bg =
    kind === "accent" ? theme.accent
    : kind === "swap" ? theme.text
    : kind === "photo" ? UNDER_PHOTO
    : /^#[0-9a-f]{6}$/i.test(own) ? own : "#17324d";
  const words =
    kind === "swap" ? theme.bg
    : kind === "accent" ? readable(bg, 4, ["#ffffff", theme.text, "#111111"])
    : readable(bg, 7, [theme.text, theme.bg, "#ffffff", "#111111"]);
  const link =
    kind === "accent" || kind === "photo"
      ? words
      : readable(bg, 4.5, [theme.accent, towardsWhite(theme.accent, 0.4), towardsWhite(theme.accent, 0.65), words]);
  // A button the colour of what's behind it is only words, so it's turned over.
  const lost = kind === "accent" || (contrast(theme.accent, bg) ?? 9) < 1.5;
  const [button, on] = lost ? [words, bg] : [theme.accent, "#ffffff"];

  return {
    kind,
    style: `--band:${bg};--bg:${bg};--text:${words};--muted:color-mix(in srgb, ${words} ${kind === "photo" ? 90 : 80}%, ${bg});--link:${link};--btn:${button};--btn-ink:${on}`,
    ...(kind === "photo" && {
      photo: {
        src: props.backPhoto,
        place: props.backPlace === "top" ? "0%" : props.backPlace === "bottom" ? "100%" : "50%",
        shade: photoShade(props.backShade),
      },
    }),
  };
}

/**
 * Only in a page that has something reaching the edges, so every other page
 * comes out exactly as it did before there were any.
 *
 * 100vw counts the scrollbar and the page doesn't, so anything that wide pokes
 * out by half of one. Clipped on the body: on <main> it would be cut to the column.
 */
export const EDGE_CSS = `
body { overflow-x: clip; }`;

export const BAND_CSS = `
.band { position: relative; isolation: isolate; padding-block: calc(var(--pad) * 0.75); }
.band::before { content: ""; position: absolute; z-index: -1; inset: 0 calc(50% - 50vw); background: var(--band); }
.band--photo { background: none; }
.band--photo::before { background: rgb(8 12 16 / var(--shade)); }
.band__photo { position: absolute; z-index: -2; top: 0; left: calc(50% - 50vw); width: 100vw; height: 100%; object-fit: cover; background: #14181d; }
.band--flush { padding-block: 0; }
.band--set { color: var(--text); }
.band--set a:not(.btn, .link-btn), .band--set .btn--outline, .band--set .btn--soft, .band--set .btn--link, .band--set .faq__q::after { color: var(--link); }
.band--set .btn:not(.btn--outline, .btn--soft, .btn--link), .band--set .link-btn { background: var(--btn); border-color: var(--btn); color: var(--btn-ink); }
.band--set .btn--outline { border-color: currentColor; }
.band--set .btn--soft { background: color-mix(in srgb, currentColor 18%, transparent); }
/* The band is the background now, so the hero's own box would only be a box in a box. */
.band .hero { background: none; margin-top: 0; padding-inline: 0; }
.band h1 { line-height: 1.04; }
.band .hero--screen { min-height: 80vh; }
.band .site-footer { margin-top: 0; border-top: 0; }
.page > .band:has(.site-footer--bottom):last-child { position: sticky; top: 100vh; }`;
