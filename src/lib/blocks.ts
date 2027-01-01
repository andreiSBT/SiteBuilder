import { BACK_FIELDS, ON_PHOTO, photoShade } from "./bands";
import { richToHtml } from "./sanitize";
import type { BlockDef, BlockProps, BlockType, Field, RenderOpts, Theme } from "./types";

/** Escape untrusted text before putting it into HTML. */
export function esc(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const SAFE_SCHEME = /^(https?|mailto|tel):/i;
const ANY_SCHEME = /^[a-z][a-z0-9+.-]*:/i;
/** "example.com", "portal.example.co.uk/path" — a host typed without a scheme. */
const BARE_HOST = /^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#].*)?$/i;
const BARE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** "about.html", "menu.pdf" — a file sitting next to this one, not a website. */
const BARE_FILE = /^[^/?#]+\.(html?|php|aspx?|pdf|txt|md|css|js|json|xml|csv|zip|png|jpe?g|gif|svg|webp|ico|mp[34]|mov|docx?|xlsx?|pptx?)$/i;

/**
 * Work out what a typed link actually means.
 *
 * People type "portal.example.com" far more often than "https://portal.example.com",
 * so a bare host gets https:// put in front of it rather than being thrown away.
 * Anything carrying a scheme we don't trust (javascript:, data:) becomes "#".
 */
export function normalizeUrl(value: unknown): string {
  // Browsers skip control characters in a link, so "java\nscript:" runs. They have to go
  // before anything looks for a scheme.
  const raw = String(value ?? "").replace(/[\u0000-\u001f\u007f]+/g, "").trim();
  if (raw === "") return "";
  // Fragments and relative paths are already fine.
  if (/^([#/]|\.\.?\/)/.test(raw)) return raw;
  if (ANY_SCHEME.test(raw)) return SAFE_SCHEME.test(raw) ? raw : "#";
  if (BARE_EMAIL.test(raw)) return `mailto:${raw}`;
  if (BARE_FILE.test(raw)) return raw;
  if (BARE_HOST.test(raw)) return `https://${raw}`;
  // Something like "about.html" — a relative file next to this one.
  return raw;
}

/** Escape a URL for HTML, after working out what it means. */
export function escUrl(value: unknown): string {
  return esc(normalizeUrl(value));
}

/**
 * A font size in px. 0 means "use the default for this block".
 * Rendered as min(Npx, Nvw) so a huge size still fits a phone screen.
 */
function sizeStyle(value: unknown, vw: number): string {
  const size = Number(value);
  if (!Number.isFinite(size) || size <= 0) return "";
  const clamped = Math.min(400, Math.max(8, size));
  return `;font-size:min(${clamped}px, ${vw}vw)`;
}

const SIZE_FIELD = (max: number) => ({
  key: "size",
  label: "Size of all the text (0 = automatic)",
  type: "number" as const,
  min: 0,
  max,
  step: 1,
});

/**
 * Marks a piece of text as editable in place. Only ever added in the editor's
 * preview — the exported file has none of these.
 *
 * `rich` text keeps its inline formatting; `plain` text is stored as words.
 */
function edit(opts: RenderOpts | undefined, path: string, kind: "rich" | "plain" = "rich") {
  if (!opts?.edit) return "";
  return ` data-edit="${esc(path)}" data-edit-kind="${kind}"`;
}

/**
 * A named choice, falling back when the value is missing or unknown.
 *
 * Every one of these was added after sites already existed, so a block saved
 * before the control existed has no value at all — and must keep rendering
 * exactly as it did. The fallback is always "how it looked before".
 */
function choice(value: unknown, allowed: readonly string[], fallback: string): string {
  const v = String(value ?? "");
  return allowed.includes(v) ? v : fallback;
}

/** A class like "btn--pill", left out entirely when the choice is the default. */
function modifier(base: string, value: string, skip: string): string {
  return value === skip ? "" : ` ${base}--${value}`;
}

const SHAPE_FIELD = {
  key: "shape",
  label: "Corners",
  type: "select" as const,
  options: [
    { value: "theme", label: "Follow the theme" },
    { value: "square", label: "Square" },
    { value: "rounded", label: "Rounded" },
    { value: "pill", label: "Pill" },
  ],
};

const SHAPES = ["theme", "square", "rounded", "pill"] as const;
const SIZES = ["small", "medium", "large"] as const;
const WIDTHS = ["auto", "wide", "full"] as const;

const ALIGN_FIELD = {
  key: "align",
  label: "Alignment",
  type: "select" as const,
  options: [
    { value: "left", label: "Left" },
    { value: "center", label: "Center" },
    { value: "right", label: "Right" },
  ],
};

/**
 * Position, size and corners set by dragging the button around the page.
 *
 * Five numbers, all of which mean "leave it alone" at 0: an exact width and
 * height, a nudge across and down, and a corner radius that beats the shape
 * preset. The hero has a button too, so the same five live there under
 * `buttonX`, `buttonW` and so on — hence the prefix.
 */
export const BOX_KEYS = ["x", "y", "w", "h", "r"] as const;

export type BoxKey = (typeof BOX_KEYS)[number];

const BOX_LIMITS: Record<BoxKey, [number, number]> = {
  x: [-600, 600],
  y: [-400, 400],
  w: [0, 1200],
  h: [0, 400],
  r: [0, 400],
};

/** Where one of those five numbers lives on a block: "w", or "buttonW". */
export function boxKey(prefix: string, key: BoxKey): string {
  return prefix ? prefix + key.toUpperCase() : key;
}

function boxNumber(value: unknown, key: BoxKey): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  const [lo, hi] = BOX_LIMITS[key];
  return Math.round(Math.min(hi, Math.max(lo, n)));
}

/** Write a dragged box back onto a block's props, ignoring anything odd. */
export function applyBox(
  props: BlockProps,
  prefix: string,
  patch: Record<string, unknown>
): BlockProps {
  const next = { ...props };
  for (const key of BOX_KEYS) {
    if (patch[key] === undefined) continue;
    next[boxKey(prefix, key)] = boxNumber(patch[key], key);
  }
  return next;
}

/** A picture's width as a share of the page, and its height as a share of that. In percent. */
const PICTURE_SIZE = { width: { from: 10, to: 100, usual: 100 }, tall: { from: 10, to: 300, usual: 56 } } as const;

function pictureNumber(value: unknown, key: keyof typeof PICTURE_SIZE): number {
  const { from, to, usual } = PICTURE_SIZE[key];
  const n = Number(value ?? NaN);
  return Number.isFinite(n) ? Math.min(to, Math.max(from, n)) : usual;
}

const FRAME_WIDTH = 6;
const FRAMES: Record<string, string> = { accent: "var(--accent)", black: "#000000", white: "#ffffff" };

/** Drawn inside the picture's own size, so a thicker frame doesn't make it any wider. */
function frameWidth(p: BlockProps): number {
  if (choice(p.frame, ["none", "accent", "black", "white", "own"], "none") === "none") return 0;
  const n = Number(p.frameWidth ?? NaN);
  return Number.isFinite(n) ? Math.min(40, Math.max(1, n)) : FRAME_WIDTH;
}

function pictureFrame(p: BlockProps): string {
  const kind = choice(p.frame, ["none", "accent", "black", "white", "own"], "none");
  if (kind === "none") return "";
  const own = /^#[0-9a-f]{6}$/i.test(String(p.frameColor)) ? String(p.frameColor) : "#000000";
  return `box-sizing:border-box;border:${frameWidth(p)}px solid ${kind === "own" ? own : FRAMES[kind]}`;
}

/** How words sit on a picture. Shown only once there are some. */
const ON_PICTURE_FIELDS = (when: Field["when"]): Field[] => [
  {
    key: "overAlign",
    label: "Side the words are on",
    type: "select",
    options: [
      // First, because the panel shows the first one for a picture without this.
      { value: "center", label: "Center" },
      { value: "left", label: "Left" },
      { value: "right", label: "Right" },
    ],
    when,
  },
  { key: "overShade", label: "How dark the picture goes (%)", type: "number", min: 0, max: 90, step: 5, usual: 45, when },
];

/** A picture with a heading and some text on it. `inset` keeps the darkening off its frame. */
function onPicture(
  p: BlockProps,
  theme: Theme,
  o: RenderOpts | undefined,
  { picture, place, extra = "", button = "", inset = 0 }: { picture: string; place: string; extra?: string; button?: string; inset?: number }
): string {
  const heading = p.heading || o?.edit ? `<h2${edit(o, "heading")} data-placeholder="Type on the picture…">${richToHtml(p.heading)}</h2>` : "";
  const text = p.text || o?.edit ? `<div class="prose"${edit(o, "text")} data-placeholder="And some smaller words…">${richToHtml(p.text, { paragraphs: true })}</div>` : "";
  // With nothing written on it there's no reason to darken it.
  if (!heading && !text && !button) return picture;
  const align = choice(p.overAlign, ["center", "left", "right"], "center");
  return `<div class="over over--${place} over--${align}${extra}">
          ${picture}
          <div class="over__words band--set" style="${ON_PHOTO(theme)};--shade:${photoShade(p.overShade)}${inset ? `;margin:${inset}px;border-radius:max(0px, calc(var(--radius) - ${inset}px))` : ""}">
            ${heading}
            ${text}${button}
          </div>
        </div>`;
}

/** Write a dragged size back onto a picture. A height of its own is a shape of its own. */
export function applySize(props: BlockProps, patch: Record<string, unknown>): BlockProps {
  const next = { ...props };
  if (patch.width !== undefined) next.width = pictureNumber(patch.width, "width");
  if (patch.tall !== undefined) Object.assign(next, { shape: "own", tall: pictureNumber(patch.tall, "tall") });
  return next;
}

/**
 * The inline style for a hand-placed button.
 *
 * The offset goes through custom properties rather than `transform` directly,
 * because `.btn:hover` lifts the button by a pixel — a transform written here
 * would be replaced by that one the moment the pointer arrived.
 */
function boxStyle(p: BlockProps, prefix: string): string {
  const at = (key: BoxKey) => boxNumber(p[boxKey(prefix, key)], key);
  const w = at("w");
  const h = at("h");
  const x = at("x");
  const y = at("y");
  const r = at("r");
  let style = "";
  if (w > 0) style += `;width:${w}px;text-align:center`;
  // A fixed height only holds the words in the middle if the box is a flex one.
  if (h > 0) style += `;height:${h}px;display:inline-flex;align-items:center;justify-content:center`;
  if (x) style += `;--bx:${x}px`;
  if (y) style += `;--by:${y}px`;
  if (r > 0) style += `;border-radius:${r}px`;
  return style;
}

/** The five drag-me-anywhere fields, so the panel and the page stay in step. */
function boxFields(prefix: string): Field[] {
  const key = (k: BoxKey) => boxKey(prefix, k);
  return [
    { key: key("r"), label: "Corner roundness (0 = use the shape)", type: "number", min: 0, max: 400, step: 1 },
    { key: key("w"), label: "Exact width (0 = automatic)", type: "number", min: 0, max: 1200, step: 5 },
    { key: key("h"), label: "Exact height (0 = automatic)", type: "number", min: 0, max: 400, step: 5 },
    { key: key("x"), label: "Nudge across", type: "number", min: -600, max: 600, step: 1 },
    { key: key("y"), label: "Nudge down", type: "number", min: -400, max: 400, step: 1 },
  ];
}

/** Every box number starts at 0, meaning "however it would look anyway". */
function boxDefaults(prefix: string): BlockProps {
  const out: BlockProps = {};
  for (const key of BOX_KEYS) out[boxKey(prefix, key)] = 0;
  return out;
}

/**
 * What gets written onto the button itself: the hand-set box, plus — in the
 * editor only — the marker the drag handles look for. `data-box` carries the
 * prefix, so the handles know whether they're moving a button block or the one
 * inside a hero.
 */
function boxAttrs(p: BlockProps, prefix: string, o?: RenderOpts): string {
  const style = boxStyle(p, prefix);
  return (
    (style ? ` style="${style.slice(1)}"` : "") + (o?.edit ? ` data-box="${esc(prefix)}"` : "")
  );
}

/**
 * The classes for one button. The hero has a button too, so this lives outside
 * both blocks — a hero button takes the defaults and reads them from nothing.
 */
/** The cards, rows or pictures in a list field, whatever state it's in. */
const listOf = (value: unknown) =>
  Array.isArray(value) ? (value as Record<string, unknown>[]).filter(Boolean) : [];

/** The optional line above a list of things. */
const titleHtml = (p: BlockProps, o?: RenderOpts) =>
  p.title ? `<h2${edit(o, "title", "plain")}>${esc(p.title)}</h2>` : "";

/**
 * Where a pasted video address leads, and its picture.
 *
 * A link with a picture rather than a player: published pages are sandboxed, and
 * the players refuse to run in one. It also means no video site hears about a
 * visitor who doesn't press it.
 */
function videoPicture(url: string): string {
  const id = youtubeId(url);
  return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : "";
}

export const youtubeId = (url: string): string | undefined =>
  /(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([\w-]{11})/i.exec(url)?.[1];

const RATING = { key: "rate", is: "yes" } as const;

/**
 * Five stars to press, then room for a comment. It's sent the way a contact form is.
 *
 * They're radio buttons underneath, so the arrow keys work and a screen reader says
 * "4 of 5". The rest stays out of the way until one is picked, and looks the same
 * whichever that was: hiding the comment box from happy people, or showing only
 * them the way to Google, is how a rating stops being worth anything.
 */
function ratingForm(p: BlockProps, stars: string, o?: RenderOpts): string {
  const label = (key: string) => `<span${edit(o, key, "plain")}>${esc(p[key])}</span>`;
  const wrap = o?.edit ? "div" : "label";
  const inert = o?.edit ? ' tabindex="-1" readonly' : "";
  const open = p.comments === "yes";
  const note = open ? p.publicNote || PUBLIC_NOTE : p.privacy;
  const five = [1, 2, 3, 4, 5]
    .map((n) => (o?.edit ? `<span class="rate__star">★</span>` : `<label class="rate__star"><input type="radio" name="rating" value="${n}" aria-label="${n} / 5" required>★</label>`))
    .join("");
  return `<form class="form rate" data-form data-thanks="${esc(p.thanks)}" data-already="${esc(p.already)}" data-failed="${esc(p.failed)}">
        <div class="rate__stars${stars === "accent" ? " stars--accent" : ""}" role="radiogroup" aria-label="★ 1–5">${five}</div>
        <div class="rate__more">
          <${wrap} class="field">${label("emailLabel")}<input type="email" name="email" autocomplete="email" maxlength="200" required${inert}></${wrap}>
          <${wrap} class="field">${label("messageLabel")}<textarea name="message" rows="3" maxlength="2000"${inert}></textarea></${wrap}>
          <${wrap} class="field">${label("nameLabel")}<input name="name" autocomplete="name" maxlength="200"${inert}></${wrap}>
          ${o?.edit ? `<span class="btn"${edit(o, "buttonText", "plain")}>${esc(p.buttonText)}</span>` : `<button type="button" class="btn">${esc(p.buttonText)}</button>`}
          ${note ? `<p class="form__privacy"${edit(o, open ? "publicNote" : "privacy", "plain")}>${esc(note)}</p>` : ""}
        </div>
        ${open ? '<input type="hidden" name="public" value="yes">\n        ' : ""}<input class="form__trap" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
        <p class="form__note" role="status" hidden></p>
      </form>`;
}

/** Never left out: a comment can only go on the page if whoever wrote it was told it might. */
const PUBLIC_NOTE = "We may show your comment on this page, with your name if you give one. Never your email.";

/** The comments the owner has picked, fetched like the average is. */
function commentList(p: BlockProps, o?: RenderOpts): string {
  const title = p.commentsLabel ? `<h3${edit(o, "commentsLabel", "plain")}>${esc(p.commentsLabel)}</h3>` : "";
  return `<div class="rate__said${p.stars === "accent" ? " rate__said--accent" : ""}" data-said${o?.edit ? "" : " hidden"}>${title}<ul>${o?.edit ? "<li>Nothing is shown until you pick it. Open a comment in Messages and press “Show on the page”.</li>" : ""}</ul></div>`;
}

/**
 * What people have given so far. A published page is a file, so it asks for the number when
 * it's opened, and the line stays hidden until there is one: no ratings is not nought out of five.
 */
function averageLine(p: BlockProps, o?: RenderOpts): string {
  return `<p class="rate__average" data-average${o?.edit ? "" : " hidden"}><span${edit(o, "averageLabel", "plain")}>${esc(p.averageLabel)}</span> <b>${o?.edit ? "– / 5" : ""}</b></p>`;
}

/** What each picture shape actually means, as a CSS aspect ratio. */
const RATIOS: Record<string, string> = {
  wide: "16 / 9",
  photo: "4 / 3",
  square: "1 / 1",
  tall: "3 / 4",
  banner: "21 / 9",
};

export function btnClass(p: BlockProps): string {
  const variant = choice(p.variant, ["solid", "outline", "soft", "link"], "solid");
  return (
    "btn" +
    modifier("btn", variant, "solid") +
    modifier("btn", choice(p.shape, SHAPES, "theme"), "theme") +
    modifier("btn", choice(p.size, SIZES, "medium"), "medium") +
    modifier("btn", choice(p.width, WIDTHS, "auto"), "auto")
  );
}

const EDGE_FIELD: Field = {
  key: "edge",
  label: "How far it goes",
  type: "select",
  options: [
    { value: "no", label: "As wide as the page" },
    { value: "yes", label: "To the edges of the screen" },
  ],
};

export const BLOCKS: Record<BlockType, BlockDef> = {
  hero: {
    type: "hero",
    name: "Hero",
    icon: "★",
    description: "Big headline at the top of the page",
    fields: [
      { key: "heading", label: "Headline", type: "rich" },
      { key: "subheading", label: "Subtitle", type: "rich" },
      SIZE_FIELD(200),
      { key: "buttonText", label: "Button text", type: "text" },
      { key: "buttonLink", label: "Button goes to", type: "pagelink" },
      {
        key: "buttonVariant",
        label: "Button style",
        type: "select",
        options: [
          { value: "solid", label: "Solid" },
          { value: "outline", label: "Outline" },
          { value: "soft", label: "Soft tint" },
          { value: "link", label: "Just a link" },
        ],
      },
      {
        key: "buttonShape",
        label: "Button corners",
        type: "select",
        options: [
          { value: "theme", label: "Follow the theme" },
          { value: "square", label: "Square" },
          { value: "rounded", label: "Rounded" },
          { value: "pill", label: "Pill" },
        ],
      },
      {
        key: "buttonSize",
        label: "Button size",
        type: "select",
        options: [
          { value: "small", label: "Small" },
          { value: "medium", label: "Medium" },
          { value: "large", label: "Large" },
        ],
      },
      ...boxFields("button"),
      {
        key: "height",
        label: "How tall",
        type: "select",
        options: [
          { value: "compact", label: "Compact" },
          { value: "normal", label: "Normal" },
          { value: "tall", label: "Tall" },
          { value: "screen", label: "Fills the screen" },
        ],
      },
      {
        key: "style",
        label: "Background",
        type: "select",
        options: [
          { value: "plain", label: "Plain" },
          { value: "tint", label: "Accent tint" },
          { value: "gradient", label: "Gradient" },
        ],
      },
      ALIGN_FIELD,
    ],
    defaults: () => ({
      heading: "Build something great",
      subheading: "A short sentence that tells people what this site is about.",
      buttonText: "Get started",
      buttonLink: "#",
      buttonVariant: "solid",
      buttonShape: "theme",
      buttonSize: "medium",
      ...boxDefaults("button"),
      size: 0,
      height: "normal",
      style: "tint",
      align: "center",
    }),
    toHtml: (p, _theme, o) => {
      const cls = btnClass({
        variant: p.buttonVariant,
        shape: p.buttonShape,
        size: p.buttonSize,
      });
      const button = p.buttonText
        ? `\n        <a class="${cls}" href="${escUrl(p.buttonLink)}"${boxAttrs(p, "button", o)}${edit(o, "buttonText", "plain")}>${esc(p.buttonText)}</a>`
        : "";
      const height = choice(p.height, ["compact", "normal", "tall", "screen"], "normal");
      // The contents are wrapped because "fills the screen" centres them
      // vertically, and a flex child would otherwise be stretched to the full
      // width — which turns a button into a banner.
      return `<section class="block hero hero--${esc(p.style)}${modifier("hero", height, "normal")}" style="text-align:${esc(p.align)}">
      <div class="hero__inner">
        <h1 style="${sizeStyle(p.size, 14).slice(1)}"${edit(o, "heading")}>${richToHtml(p.heading)}</h1>
        ${p.subheading || o?.edit ? `<p class="lead"${edit(o, "subheading")} data-placeholder="Add a subtitle…">${richToHtml(p.subheading)}</p>` : ""}${button}
      </div>
    </section>`;
    },
  },

  heading: {
    type: "heading",
    name: "Heading",
    icon: "H",
    description: "A section title",
    fields: [
      { key: "text", label: "Text", type: "rich" },
      SIZE_FIELD(200),
      ALIGN_FIELD,
    ],
    defaults: () => ({ text: "A section title", size: 0, align: "left" }),
    // Always an <h2>: the size slider handles how big it looks, and screen
    // readers still get a real heading.
    toHtml: (p, _theme, o) => `<section class="block block--heading">
      <h2 style="text-align:${esc(p.align)}${sizeStyle(p.size, 14)}"${edit(o, "text")}>${richToHtml(p.text)}</h2>
    </section>`,
  },

  text: {
    type: "text",
    name: "Text",
    icon: "¶",
    description: "A paragraph of writing",
    fields: [
      { key: "text", label: "Text", type: "rich" },
      SIZE_FIELD(120),
      ALIGN_FIELD,
    ],
    defaults: () => ({
      text: "Write whatever you want here.\n\nLeave a blank line to start a new paragraph.",
      size: 0,
      align: "left",
    }),
    toHtml: (p, _theme, o) => `<section class="block prose" style="text-align:${esc(p.align)}${sizeStyle(p.size, 9)}"${edit(o, "text")}>
      ${richToHtml(p.text, { paragraphs: true })}
    </section>`,
  },

  image: {
    type: "image",
    name: "Image",
    icon: "▣",
    description: "A picture of yours, or one from the web",
    fields: [
      { key: "src", label: "Picture", type: "image" },
      { key: "alt", label: "Description (for screen readers)", type: "text" },
      {
        key: "over",
        label: "Words on the picture",
        type: "select",
        options: [
          { value: "none", label: "None" },
          { value: "top", label: "At the top" },
          { value: "middle", label: "In the middle" },
          { value: "bottom", label: "At the bottom" },
        ],
      },
      { key: "heading", label: "Big words", type: "rich", when: { key: "over", is: "any" } },
      { key: "text", label: "Smaller words", type: "rich", when: { key: "over", is: "any" } },
      ...ON_PICTURE_FIELDS({ key: "over", is: "any" }),
      { key: "caption", label: "Caption", type: "text" },
      { key: "rounded", label: "Rounded corners", type: "select", options: [
        { value: "yes", label: "Yes" },
        { value: "no", label: "No" },
      ] },
      {
        key: "shape",
        label: "Shape",
        type: "select",
        options: [
          { value: "original", label: "However the picture comes" },
          { value: "wide", label: "Wide (16:9)" },
          { value: "photo", label: "Photo (4:3)" },
          { value: "square", label: "Square" },
          { value: "tall", label: "Tall (3:4)" },
          { value: "banner", label: "Banner (21:9)" },
          { value: "own", label: "Your own height" },
        ],
      },
      { key: "tall", label: "How tall (% of its width)", type: "number", min: 10, max: 300, step: 1, usual: PICTURE_SIZE.tall.usual, when: { key: "shape", is: "own" } },
      EDGE_FIELD,
      { key: "width", label: "How wide (% of the page)", type: "number", min: 10, max: 100, step: 1 },
      ALIGN_FIELD,
      {
        key: "frame",
        label: "Frame",
        type: "select",
        options: [
          { value: "none", label: "No frame" },
          { value: "accent", label: "Theme colour" },
          { value: "black", label: "Black" },
          { value: "white", label: "White" },
          { value: "own", label: "Your own colour" },
        ],
      },
      { key: "frameColor", label: "Frame colour", type: "color", when: { key: "frame", is: "own" } },
      { key: "frameWidth", label: "Frame thickness (px)", type: "number", min: 1, max: 40, step: 1, usual: FRAME_WIDTH, when: { key: "frame", is: "any" } },
    ],
    defaults: () => ({
      src: "https://picsum.photos/1200/700",
      alt: "A placeholder photo",
      caption: "",
      rounded: "yes",
      shape: "original",
      tall: 56,
      width: 100,
      align: "center",
      frame: "none",
      frameColor: "#b7861b",
      frameWidth: FRAME_WIDTH,
    }),
    toHtml: (p, theme, o) => {
      const shape = choice(p.shape, ["original", "wide", "photo", "square", "tall", "banner", "own"], "original");
      // A cropped picture has to be told what to do with the overflow, or the
      // browser squashes it instead of trimming it.
      const ratio = shape === "own" ? `100/${pictureNumber(p.tall, "tall")}` : RATIOS[shape];
      const crop = shape === "original" ? "" : `aspect-ratio:${ratio};object-fit:cover;height:100%;`;
      const look = crop + pictureFrame(p);
      const place = choice(p.over, ["none", "top", "middle", "bottom"], "none");
      const plain = `<img src="${escUrl(p.src)}" alt="${esc(p.alt)}" loading="lazy"${look ? ` style="${look}"` : ""}>`;
      const picture = place === "none" ? plain : onPicture(p, theme, o, { picture: plain, place, inset: frameWidth(p) });
      // Nothing to drag on one that's as wide as the screen, so it isn't marked for it.
      if (p.edge === "yes") {
        return `<section class="block block--edge">
      <figure class="figure figure--edge">
        ${picture}
        ${p.caption ? `<figcaption${edit(o, "caption", "plain")}>${esc(p.caption)}</figcaption>` : ""}
      </figure>
    </section>`;
      }
      const width = pictureNumber(p.width, "width");
      const align = choice(p.align, ["left", "center", "right"], "center");
      // Narrower than the page? Then it needs to be told which side to sit on.
      const where =
        width >= 100
          ? ""
          : `;max-width:${width}%;margin-inline:${align === "left" ? "0 auto" : align === "right" ? "auto 0" : "auto"}`;
      return `<section class="block">
      <figure class="figure${p.rounded === "yes" ? " figure--rounded" : ""}" style="text-align:${esc(align)}${where}"${o?.edit ? ` data-size="${align}"` : ""}>
        ${picture}
        ${p.caption ? `<figcaption${edit(o, "caption", "plain")}>${esc(p.caption)}</figcaption>` : ""}
      </figure>
    </section>`;
    },
  },

  split: {
    type: "split",
    name: "Picture and words",
    icon: "◧",
    description: "A picture beside words, or behind them",
    fields: [
      { key: "src", label: "Picture", type: "image" },
      { key: "alt", label: "Description (for screen readers)", type: "text" },
      { key: "heading", label: "Heading", type: "rich" },
      { key: "text", label: "Text", type: "rich" },
      { key: "buttonText", label: "Button text (empty for none)", type: "text" },
      { key: "buttonLink", label: "Button goes to", type: "pagelink" },
      {
        key: "side",
        label: "Where the picture goes",
        type: "select",
        options: [
          { value: "left", label: "On the left" },
          { value: "right", label: "On the right" },
          { value: "over", label: "Behind the words" },
        ],
      },
      ...ON_PICTURE_FIELDS({ key: "side", is: "over" }),
      { key: "share", label: "How much the picture takes (%)", type: "number", min: 30, max: 70, step: 5, when: { key: "side", not: "over" } },
      EDGE_FIELD,
      {
        key: "shape",
        label: "Shape",
        type: "select",
        options: [
          { value: "photo", label: "Photo (4:3)" },
          { value: "square", label: "Square" },
          { value: "tall", label: "Tall (3:4)" },
          { value: "wide", label: "Wide (16:9)" },
        ],
        when: { key: "edge", is: "no" },
      },
    ],
    defaults: () => ({
      src: "https://picsum.photos/id/1051/1200/900",
      alt: "",
      heading: "Say one thing here",
      text: "And a little more about it here, next to a picture that shows it.",
      buttonText: "",
      buttonLink: "",
      side: "left",
      share: 50,
      edge: "no",
      shape: "photo",
    }),
    toHtml: (p, theme, o) => {
      const n = Number(p.share ?? NaN);
      const share = Number.isFinite(n) ? Math.min(70, Math.max(30, n)) : 50;
      const edge = p.edge === "yes";
      const shape = choice(p.shape, ["photo", "square", "tall", "wide"], "photo");
      const button = p.buttonText
        ? `\n        <a class="btn" href="${escUrl(p.buttonLink || "#")}"${edit(o, "buttonText", "plain")}>${esc(p.buttonText)}</a>`
        : "";
      if (p.side === "over") {
        const picture = p.src
          ? `<img src="${escUrl(p.src)}" alt="${esc(p.alt)}" loading="lazy" style="aspect-ratio:${edge ? "auto" : RATIOS[shape]}">`
          : `<div class="over__none"></div>`;
        return `<section class="block${edge ? " block--edge" : ""}">
      <div class="figure figure--${edge ? "edge" : "rounded"}">
        ${onPicture(p, theme, o, { picture, place: "middle", extra: edge ? " over--screen" : "", button })}
      </div>
    </section>`;
      }
      // The picture always comes first in the page, so a phone shows it above its words.
      return `<section class="block split split--${choice(p.side, ["left", "right"], "left")}${edge ? " split--edge" : ""}" style="--pic:${share}fr;--words:${100 - share}fr;--part:${(100 - share) / 100}">
      <figure class="split__pic">${
        p.src
          ? `<img src="${escUrl(p.src)}" alt="${esc(p.alt)}" loading="lazy"${edge ? "" : ` style="aspect-ratio:${RATIOS[shape]}"`}>`
          : o?.edit ? `<div class="gallery__empty" style="aspect-ratio:${RATIOS[shape]}">No picture yet</div>` : ""
      }</figure>
      <div class="split__words">
        ${p.heading || o?.edit ? `<h2${edit(o, "heading")} data-placeholder="Add a heading…">${richToHtml(p.heading)}</h2>` : ""}
        ${p.text || o?.edit ? `<div class="prose"${edit(o, "text")} data-placeholder="Add some words…">${richToHtml(p.text, { paragraphs: true })}</div>` : ""}${button}
      </div>
    </section>`;
    },
  },

  button: {
    type: "button",
    name: "Button",
    icon: "▭",
    description: "A link that looks like a button",
    fields: [
      { key: "text", label: "Button text", type: "text" },
      { key: "link", label: "Goes to", type: "pagelink" },
      {
        key: "variant",
        label: "Style",
        type: "select",
        options: [
          { value: "solid", label: "Solid" },
          { value: "outline", label: "Outline" },
          { value: "soft", label: "Soft tint" },
          { value: "link", label: "Just a link" },
        ],
      },
      SHAPE_FIELD,
      {
        key: "size",
        label: "Size",
        type: "select",
        options: [
          { value: "small", label: "Small" },
          { value: "medium", label: "Medium" },
          { value: "large", label: "Large" },
        ],
      },
      {
        key: "width",
        label: "Stretch",
        type: "select",
        options: [
          { value: "auto", label: "As wide as the words" },
          { value: "wide", label: "Wide" },
          { value: "full", label: "Full width" },
        ],
      },
      ALIGN_FIELD,
      ...boxFields(""),
    ],
    defaults: () => ({
      text: "Click me",
      link: "#",
      variant: "solid",
      shape: "theme",
      size: "medium",
      width: "auto",
      align: "left",
      ...boxDefaults(""),
    }),
    toHtml: (p, _theme, o) => `<section class="block" style="text-align:${esc(p.align)}">
      <a class="${btnClass(p)}" href="${escUrl(p.link)}"${boxAttrs(p, "", o)}${edit(o, "text", "plain")}>${esc(p.text)}</a>
    </section>`,
  },

  features: {
    type: "features",
    name: "Feature grid",
    icon: "⠿",
    description: "A row of cards",
    fields: [
      { key: "title", label: "Section title", type: "text" },
      {
        key: "items",
        label: "Cards",
        type: "list",
        addLabel: "Add card",
        itemFields: [
          { key: "icon", label: "Emoji", type: "text" },
          { key: "title", label: "Title", type: "rich" },
          { key: "body", label: "Description", type: "rich" },
        ],
        newItem: () => ({ icon: "✨", title: "New card", body: "Say something about it." }),
      },
      {
        key: "columns",
        label: "Cards per row",
        type: "select",
        options: [
          { value: "auto", label: "As many as fit" },
          { value: "1", label: "One" },
          { value: "2", label: "Two" },
          { value: "3", label: "Three" },
          { value: "4", label: "Four" },
        ],
      },
      {
        key: "cardStyle",
        label: "Card style",
        type: "select",
        options: [
          { value: "filled", label: "Filled" },
          { value: "outline", label: "Outlined" },
          { value: "shadow", label: "Raised" },
          { value: "plain", label: "No card at all" },
        ],
      },
      { key: "gap", label: "Space between cards (px)", type: "number", min: 0, max: 48, step: 4 },
      ALIGN_FIELD,
    ],
    defaults: () => ({
      title: "Why it's good",
      columns: "auto",
      cardStyle: "filled",
      gap: 16,
      align: "left",
      items: [
        { icon: "⚡", title: "Fast", body: "Loads instantly, everywhere." },
        { icon: "🎨", title: "Pretty", body: "Looks good without any effort." },
        { icon: "🔧", title: "Simple", body: "No setup, no config files." },
      ],
    }),
    toHtml: (p, _theme, o) => {
      const items = listOf(p.items);
      const cards = items
        .map(
          (item, i) => `<div class="card">
          ${item.icon ? `<div class="card__icon">${esc(item.icon)}</div>` : ""}
          <h3${edit(o, `items.${i}.title`)}>${richToHtml(item.title)}</h3>
          <p${edit(o, `items.${i}.body`)}>${richToHtml(item.body)}</p>
        </div>`
        )
        .join("\n        ");
      const columns = choice(p.columns, ["auto", "1", "2", "3", "4"], "auto");
      const style = choice(p.cardStyle, ["filled", "outline", "shadow", "plain"], "filled");
      const g = Number(p.gap);
      const gap = Number.isFinite(g) ? Math.min(48, Math.max(0, g)) : 16;
      const align = choice(p.align, ["left", "center", "right"], "left");
      return `<section class="block cards--${esc(style)}" style="text-align:${esc(align)}">
      ${titleHtml(p, o)}
      <div class="grid${modifier("grid", columns, "auto")}" style="gap:${gap}px">
        ${cards}
      </div>
    </section>`;
    },
  },

  gallery: {
    type: "gallery",
    name: "Gallery",
    icon: "▦",
    description: "Several pictures side by side",
    fields: [
      { key: "title", label: "Section title", type: "text" },
      {
        key: "items",
        label: "Pictures",
        type: "list",
        addLabel: "Add picture",
        itemFields: [
          { key: "src", label: "Picture", type: "image" },
          { key: "alt", label: "Description (for screen readers)", type: "text" },
          { key: "caption", label: "Caption", type: "rich" },
        ],
        newItem: () => ({ src: "", alt: "" }),
      },
      {
        key: "columns",
        label: "Pictures per row",
        type: "select",
        options: [
          { value: "2", label: "Two" },
          { value: "3", label: "Three" },
          { value: "4", label: "Four" },
        ],
      },
      {
        key: "shape",
        label: "Shape",
        type: "select",
        options: [
          { value: "square", label: "Square" },
          { value: "photo", label: "Photo (4:3)" },
          { value: "tall", label: "Tall (3:4)" },
        ],
      },
      {
        key: "captions",
        label: "Where captions go",
        type: "select",
        options: [
          { value: "under", label: "Under each picture" },
          { value: "over", label: "On the picture" },
        ],
      },
      { key: "gap", label: "Space between (px)", type: "number", min: 0, max: 48, step: 4 },
      EDGE_FIELD,
    ],
    defaults: () => ({
      title: "",
      columns: "3",
      shape: "square",
      gap: 12,
      items: ["one", "two", "three"].map((seed) => ({
        src: `https://picsum.photos/seed/${seed}/800/800`,
        alt: "",
      })),
    }),
    toHtml: (p, _theme, o) => {
      const shape = choice(p.shape, ["square", "photo", "tall"], "square");
      const columns = choice(p.columns, ["2", "3", "4"], "3");
      const g = Number(p.gap);
      const gap = Number.isFinite(g) ? Math.min(48, Math.max(0, g)) : 12;
      const pictures = listOf(p.items)
        // One without a picture yet is only worth showing to whoever's adding it.
        .map((item, i) => ({ item, i }))
        .filter(({ item }) => item.src || o?.edit)
        .map(({ item, i }) => {
          const picture = item.src
            ? `<img src="${escUrl(item.src)}" alt="${esc(item.alt)}" loading="lazy" style="aspect-ratio:${RATIOS[shape]}">`
            : `<div class="gallery__empty" style="aspect-ratio:${RATIOS[shape]}">No picture yet</div>`;
          return item.caption
            ? `<figure class="gallery__item">${picture}<figcaption${edit(o, `items.${i}.caption`)}>${richToHtml(item.caption)}</figcaption></figure>`
            : picture;
        })
        .join("\n        ");
      const edge = p.edge === "yes";
      return `<section class="block${edge && !p.title ? " block--edge" : ""}">
      ${titleHtml(p, o)}
      <div class="gallery gallery--${columns}${edge ? " gallery--edge" : ""}${p.captions === "over" ? " gallery--over" : ""}" style="gap:${gap}px">
        ${pictures}
      </div>
    </section>`;
    },
  },

  prices: {
    type: "prices",
    name: "Price list",
    icon: "≡",
    description: "A menu, prices, or opening hours",
    fields: [
      { key: "title", label: "Section title", type: "text" },
      {
        key: "items",
        label: "Lines",
        type: "list",
        addLabel: "Add line",
        itemFields: [
          { key: "name", label: "What", type: "text" },
          { key: "detail", label: "A little more about it", type: "text" },
          { key: "price", label: "Price, or time", type: "text" },
        ],
        newItem: () => ({ name: "Something else", detail: "", price: "" }),
      },
    ],
    defaults: () => ({
      title: "Prices",
      items: [
        { name: "The usual", detail: "What most people come for", price: "€12" },
        { name: "The big one", detail: "", price: "€20" },
        { name: "The works", detail: "Everything, with extras", price: "€35" },
      ],
    }),
    toHtml: (p, _theme, o) => {
      const rows = listOf(p.items)
        .map(
          (item, i) => `<li>
          <div><span class="prices__name"${edit(o, `items.${i}.name`, "plain")}>${esc(item.name)}</span>${
            item.detail
              ? `<span class="prices__detail"${edit(o, `items.${i}.detail`, "plain")}>${esc(item.detail)}</span>`
              : ""
          }</div>
          <span class="prices__price"${edit(o, `items.${i}.price`, "plain")}>${esc(item.price)}</span>
        </li>`
        )
        .join("\n        ");
      return `<section class="block">
      ${titleHtml(p, o)}
      <ul class="prices">
        ${rows}
      </ul>
    </section>`;
    },
  },

  faq: {
    type: "faq",
    name: "Questions",
    icon: "?",
    description: "Questions that open to show the answer",
    fields: [
      { key: "title", label: "Section title", type: "text" },
      {
        key: "items",
        label: "Questions",
        type: "list",
        addLabel: "Add question",
        itemFields: [
          { key: "question", label: "Question", type: "text" },
          { key: "body", label: "Answer", type: "rich" },
        ],
        newItem: () => ({ question: "Another question?", body: "And its answer." }),
      },
    ],
    defaults: () => ({
      title: "Questions people ask",
      items: [
        { question: "Do I need to book?", body: "It helps at weekends. Otherwise just turn up." },
        { question: "Can I pay by card?", body: "Yes, any card, and contactless." },
      ],
    }),
    toHtml: (p, _theme, o) => {
      // Always open while editing, and not a real one: pressing space in the
      // question would shut it on the person typing.
      const [box, head] = o?.edit ? ["div", "div"] : ["details", "summary"];
      const rows = listOf(p.items)
        .map(
          (item, i) => `<${box} class="faq__item">
          <${head} class="faq__q"><span${edit(o, `items.${i}.question`, "plain")}>${esc(item.question)}</span></${head}>
          <div class="faq__a prose"${edit(o, `items.${i}.body`)}>${richToHtml(item.body, { paragraphs: true })}</div>
        </${box}>`
        )
        .join("\n        ");
      return `<section class="block">
      ${titleHtml(p, o)}
      <div class="faq">
        ${rows}
      </div>
    </section>`;
    },
  },

  review: {
    type: "review",
    name: "Review us",
    icon: "☆",
    description: "Stars people press to rate you, and links to review sites",
    fields: [
      { key: "heading", label: "Heading", type: "rich" },
      { key: "text", label: "Text", type: "rich" },
      {
        key: "rate",
        label: "What pressing a star does",
        type: "select",
        options: [
          // First, because the panel shows the first one for a block from before there was a choice.
          { value: "no", label: "Goes to the first place below" },
          { value: "yes", label: "Rates you here, on the page" },
        ],
      },
      {
        key: "average",
        label: "Average rating",
        type: "select",
        when: RATING,
        options: [
          { value: "no", label: "Only you see it" },
          { value: "yes", label: "Shown on the page" },
        ],
      },
      { key: "averageLabel", label: "Words before the average", type: "text", when: RATING },
      {
        key: "comments",
        label: "Comments",
        type: "select",
        when: RATING,
        options: [
          { value: "no", label: "Only you see them" },
          { value: "yes", label: "The ones you pick are on the page" },
        ],
      },
      { key: "commentsLabel", label: "Words above the comments", type: "text", when: RATING },
      {
        key: "stars",
        label: "Stars",
        type: "select",
        options: [
          { value: "gold", label: "Gold" },
          { value: "accent", label: "Main colour" },
          { value: "none", label: "No stars" },
        ],
      },
      { key: "emailLabel", label: "Words above the box for an email", type: "text", when: RATING },
      { key: "messageLabel", label: "Words above the box for a comment", type: "text", when: RATING },
      { key: "nameLabel", label: "Words above the box for a name", type: "text", when: RATING },
      { key: "buttonText", label: "Send button", type: "text", when: RATING },
      { key: "privacy", label: "Line under Send, if only you see comments", type: "text", when: RATING },
      { key: "publicNote", label: "Line under Send, if they can go on the page", type: "text", when: RATING },
      { key: "thanks", label: "Shown once it's sent", type: "text", when: RATING },
      { key: "already", label: "Shown if they've rated before", type: "text", when: RATING },
      { key: "failed", label: "Shown if it doesn't send", type: "text", when: RATING },
      {
        key: "links",
        label: "Other places to review you",
        type: "list",
        addLabel: "Add a place",
        itemFields: [
          { key: "label", label: "Button text", type: "text" },
          { key: "href", label: "Goes to", type: "pagelink" },
        ],
        newItem: () => ({ label: "Review us on Google", href: "#" }),
      },
      {
        key: "variant",
        label: "Button style",
        type: "select",
        options: [
          { value: "solid", label: "Solid" },
          { value: "outline", label: "Outline" },
          { value: "soft", label: "Soft tint" },
        ],
      },
      SHAPE_FIELD,
      ALIGN_FIELD,
    ],
    defaults: () => ({
      heading: "How did we do?",
      text: "Pick a star. It only takes a second.",
      rate: "yes",
      average: "yes",
      averageLabel: "Average rating",
      comments: "yes",
      commentsLabel: "What people say",
      stars: "gold",
      emailLabel: "Your email",
      messageLabel: "Anything you'd like to add?",
      nameLabel: "Your name, if you like",
      buttonText: "Send",
      privacy: "Only we see your email and what you write.",
      publicNote: PUBLIC_NOTE,
      thanks: "Thank you. We read every one.",
      already: "You've already rated us. Thank you.",
      failed: "That didn't send. Please try again in a moment.",
      links: [],
      variant: "solid",
      shape: "theme",
      align: "center",
    }),
    toHtml: (p, _theme, o) => {
      const links = listOf(p.links);
      const stars = choice(p.stars, ["gold", "accent", "none"], "gold");
      // People press the stars, so they go where the first button does. A screen reader
      // and the Tab key only meet the button: it says where it goes, and once is enough.
      const first = escUrl(links[0]?.href);
      const rating = p.rate === "yes";
      const five = `<span class="stars${modifier("stars", stars, "gold")}" aria-hidden="true">★★★★★</span>`;
      const row = first && first !== "#" && !o?.edit ? `<a class="stars-link" href="${first}" tabindex="-1" aria-hidden="true">${five}</a>` : five;
      const buttons = links
        .map((l, i) => `<a class="${btnClass({ variant: p.variant, shape: p.shape })}" href="${escUrl(l.href)}"${edit(o, `links.${i}.label`, "plain")}>${esc(l.label)}</a>`)
        .join("\n        ");
      const align = choice(p.align, ["left", "center", "right"], "center");
      return `<section class="block review review--${align}">
      ${rating || stars === "none" ? "" : row}
      ${p.heading ? `<h2${edit(o, "heading")}>${richToHtml(p.heading)}</h2>` : ""}
      ${p.text ? `<div class="prose"${edit(o, "text")}>${richToHtml(p.text, { paragraphs: true })}</div>` : ""}
      ${rating && p.average === "yes" ? averageLine(p, o) : ""}
      ${rating ? ratingForm(p, stars, o) : ""}
      ${buttons ? `<div class="review__links">\n        ${buttons}\n      </div>` : ""}
      ${rating && p.comments === "yes" ? commentList(p, o) : ""}
    </section>`;
    },
  },
  video: {
    type: "video",
    name: "Video",
    icon: "▶",
    description: "A video from YouTube or anywhere else",
    fields: [
      { key: "url", label: "Video address", type: "link" },
      { key: "cover", label: "Picture (YouTube brings its own)", type: "image" },
      { key: "caption", label: "Caption", type: "text" },
    ],
    defaults: () => ({ url: "", cover: "", caption: "Watch the video" }),
    toHtml: (p, _theme, o) => {
      const url = normalizeUrl(p.url);
      if (!url && !o?.edit) return "";
      const cover = p.cover ? normalizeUrl(p.cover) : videoPicture(url);
      const caption = String(p.caption ?? "");
      return `<section class="block">
      <figure class="figure">
        <a class="video" href="${esc(url || "#")}" target="_blank" rel="noopener" aria-label="${esc(caption || "Play video")}">
          ${cover ? `<img src="${esc(cover)}" alt="" loading="lazy">` : ""}<span class="video__play" aria-hidden="true">▶</span>${
            url ? "" : `<span class="video__empty">Paste the video's address in the panel</span>`
          }
        </a>
        ${caption ? `<figcaption${edit(o, "caption", "plain")}>${esc(caption)}</figcaption>` : ""}
      </figure>
    </section>`;
    },
  },

  form: {
    type: "form",
    name: "Contact form",
    icon: "✉",
    description: "Lets visitors send you a message",
    fields: [
      { key: "heading", label: "Heading", type: "rich" },
      { key: "text", label: "A line under it", type: "rich" },
      {
        key: "phone",
        label: "Ask for a phone number",
        type: "select",
        options: [
          { value: "no", label: "No" },
          { value: "yes", label: "Yes, if they want to give one" },
        ],
      },
      { key: "nameLabel", label: "Word for “Name”", type: "text" },
      { key: "emailLabel", label: "Word for “Email”", type: "text" },
      { key: "phoneLabel", label: "Word for “Phone”", type: "text" },
      { key: "messageLabel", label: "Word for “Message”", type: "text" },
      { key: "buttonText", label: "Button text", type: "text" },
      { key: "privacy", label: "Small print: what happens to their details", type: "text" },
      { key: "thanks", label: "Shown once it's sent", type: "text" },
      { key: "failed", label: "Shown if it doesn't send", type: "text" },
    ],
    // Every word a visitor sees can be changed, because a site isn't always in
    // English and this is the one block that talks back.
    defaults: () => ({
      heading: "Get in touch",
      text: "Send a message and we'll get back to you.",
      phone: "no",
      nameLabel: "Name",
      emailLabel: "Email",
      phoneLabel: "Phone",
      messageLabel: "Message",
      buttonText: "Send",
      privacy: "We'll only use your details to reply to you.",
      thanks: "Thank you — your message has been sent.",
      failed: "That didn't send. Please try again in a moment.",
    }),
    toHtml: (p, _theme, o) => {
      // On the page being edited the words are for typing in, and clicking a
      // real label would put the caret in the box beside it instead.
      const wrap = o?.edit ? "div" : "label";
      const inert = o?.edit ? ' tabindex="-1" readonly' : "";
      const row = (key: string, control: string) =>
        `<${wrap} class="field"><span${edit(o, key, "plain")}>${esc(p[key])}</span>${control}</${wrap}>`;
      const rows = [
        row("nameLabel", `<input name="name" autocomplete="name" maxlength="200" required${inert}>`),
        row("emailLabel", `<input name="email" type="email" autocomplete="email" maxlength="200" required${inert}>`),
        ...(p.phone === "yes"
          ? [row("phoneLabel", `<input name="phone" type="tel" autocomplete="tel" maxlength="60"${inert}>`)]
          : []),
        row("messageLabel", `<textarea name="message" rows="5" maxlength="5000" required${inert}></textarea>`),
      ].join("\n        ");
      const words = `${p.heading || o?.edit ? `<h2${edit(o, "heading")} data-placeholder="Add a heading…">${richToHtml(p.heading)}</h2>` : ""}
      ${p.text || o?.edit ? `<p class="form__intro"${edit(o, "text")} data-placeholder="Add a line…">${richToHtml(p.text)}</p>` : ""}`;
      // On the page being edited it isn't a button at all: a space typed into
      // one presses it. On the real page, a plain button and a script rather than a submit: published pages are
      // sandboxed, and a sandboxed page isn't allowed to submit a form.
      return `<section class="block">
      ${words}
      <form class="form" data-form data-thanks="${esc(p.thanks)}" data-failed="${esc(p.failed)}">
        ${rows}
        <input class="form__trap" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
        ${o?.edit ? `<span class="btn"${edit(o, "buttonText", "plain")}>${esc(p.buttonText)}</span>` : `<button type="button" class="btn">${esc(p.buttonText)}</button>`}
        ${p.privacy ? `<p class="form__privacy"${edit(o, "privacy", "plain")}>${esc(p.privacy)}</p>` : ""}
        <p class="form__note" role="status" hidden></p>
      </form>
    </section>`;
    },
  },

  spacer: {
    type: "spacer",
    name: "Spacer",
    icon: "↕",
    description: "Extra gap, on top of the space blocks already leave",
    fields: [
      {
        key: "height",
        // Blocks already leave ~28px above and below themselves, so this is
        // added to that rather than being the whole gap. Saying "extra" is the
        // difference between a 48 that looks like 48 and one that looks like 104.
        label: "Extra gap (px)",
        type: "number",
        min: 0,
        max: 300,
        step: 4,
      },
      {
        key: "line",
        label: "A line across the gap",
        type: "select",
        options: [
          { value: "none", label: "Nothing, just space" },
          { value: "full", label: "All the way across" },
          { value: "short", label: "A short rule in the middle" },
          { value: "dots", label: "Dotted" },
        ],
      },
    ],
    defaults: () => ({ height: 24, line: "none" }),
    toHtml: (p) => {
      const h = Number(p.height);
      const height = Number.isFinite(h) ? Math.min(300, Math.max(0, h)) : 48;
      const line = choice(p.line, ["none", "full", "short", "dots"], "none");
      return `<div class="spacer${modifier("spacer", line, "none")}" style="height:${height}px"></div>`;
    },
  },

  footer: {
    type: "footer",
    name: "Footer",
    icon: "▁",
    description: "Small print at the bottom",
    fields: [
      { key: "text", label: "Text", type: "text" },
      {
        key: "place",
        label: "Where it sits",
        type: "select",
        options: [
          // First, because the panel shows the first one for a footer without this.
          { value: "after", label: "Wherever I put it" },
          { value: "bottom", label: "Always at the bottom" },
        ],
      },
      {
        key: "links",
        label: "Links",
        type: "list",
        addLabel: "Add link",
        itemFields: [
          { key: "label", label: "Label", type: "text" },
          { key: "href", label: "Goes to", type: "pagelink" },
        ],
        newItem: () => ({ label: "New link", href: "#" }),
      },
    ],
    defaults: () => ({
      text: "© 2026 My Site",
      place: "bottom",
      links: [{ label: "Email", href: "mailto:hello@example.com" }],
    }),
    toHtml: (p, _theme, o) => {
      const links = Array.isArray(p.links) ? (p.links as Record<string, unknown>[]) : [];
      const rendered = links
        .map((l) => `<a href="${escUrl(l.href)}">${esc(l.label)}</a>`)
        .join("\n        ");
      return `<footer class="block site-footer${modifier("site-footer", choice(p.place, ["bottom", "after"], "after"), "after")}">
      <p${edit(o, "text", "plain")}>${esc(p.text)}</p>
      ${rendered ? `<nav class="footer-links">\n        ${rendered}\n      </nav>` : ""}
    </footer>`;
    },
  },
};

// Any block can have something behind it, so it isn't written out fifteen times.
for (const def of Object.values(BLOCKS)) def.fields.push(...BACK_FIELDS);

export const BLOCK_ORDER: BlockType[] = [
  "hero",
  "heading",
  "text",
  "image",
  "split",
  "button",
  "features",
  "gallery",
  "prices",
  "faq",
  "review",
  "video",
  "form",
  "spacer",
  "footer",
];

export function newBlock(type: BlockType) {
  return {
    id: `${type}-${Math.random().toString(36).slice(2, 9)}`,
    type,
    props: BLOCKS[type].defaults(),
  };
}

export const DEFAULT_THEME: Theme = {
  accent: "#4f46e5",
  bg: "#ffffff",
  text: "#111827",
  muted: "#6b7280",
  font: "system",
  headingFont: "",
  maxWidth: 760,
  radius: 12,
  // The numbers the site had baked in before any of this was adjustable, so a
  // project made then looks identical now.
  spacing: 28,
  lineHeight: 160,
};

const COLOR = /^(#[0-9a-f]{3,8}|[a-z]{3,30}|rgba?\([\d\s.,%/]{1,40}\))$/i;

/**
 * A theme with nothing in it but colours, numbers and fonts we know.
 *
 * It goes straight into a stylesheet, and a project file can be written by
 * anyone: a "colour" of `}</style><script>` would otherwise end up running on
 * whatever page the site is published to.
 */
export function cleanTheme(raw: unknown): Theme {
  const given = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const clean = { ...DEFAULT_THEME };
  for (const key of ["accent", "bg", "text", "muted"] as const) {
    const value = given[key];
    if (typeof value === "string" && COLOR.test(value.trim())) clean[key] = value.trim();
  }
  for (const key of ["maxWidth", "radius", "spacing", "lineHeight"] as const) {
    const value = Number(given[key] ?? NaN);
    if (Number.isFinite(value)) clean[key] = value;
  }
  if (typeof given.font === "string" && Object.hasOwn(FONT_STACKS, given.font)) {
    clean.font = given.font;
  }
  if (typeof given.headingFont === "string" && Object.hasOwn(FONT_STACKS, given.headingFont)) {
    clean.headingFont = given.headingFont;
  }
  return clean;
}

export const FONT_STACKS: Record<string, string> = {
  system:
    "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  rounded: "'Trebuchet MS', 'Segoe UI', system-ui, sans-serif",
  verdana: "Verdana, Geneva, sans-serif",
  tahoma: "Tahoma, Verdana, sans-serif",
  futura: "Futura, 'Century Gothic', 'Avenir Next', sans-serif",
  serif: "Georgia, 'Times New Roman', serif",
  times: "'Times New Roman', Times, serif",
  palatino: "Palatino, 'Palatino Linotype', 'Book Antiqua', Georgia, serif",
  garamond: "Garamond, 'Apple Garamond', 'Times New Roman', serif",
  mono: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
  courier: "'Courier New', Courier, monospace",
  impact: "Impact, Haettenschweiler, 'Arial Narrow Bold', sans-serif",
  comic: "'Comic Sans MS', 'Chalkboard SE', 'Marker Felt', cursive",
  brush: "'Brush Script MT', 'Snell Roundhand', cursive",
  jost: "Jost, Futura, 'Century Gothic', sans-serif",
  familjen: "'Familjen Grotesk', 'Helvetica Neue', Arial, sans-serif",
  dmsans: "'DM Sans', 'Helvetica Neue', Arial, sans-serif",
  space: "'Space Grotesk', 'Helvetica Neue', Arial, sans-serif",
  playfair: "'Playfair Display', Georgia, serif",
  lora: "Lora, Georgia, serif",
  fraunces: "Fraunces, Georgia, serif",
  bebas: "'Bebas Neue', Impact, sans-serif",
  caveat: "Caveat, 'Bradley Hand', cursive",
};

/**
 * The ones that come over the web, so they look the same on every device. The rest
 * are whatever the visitor already has: Futura is only Futura on a Mac.
 *
 * They come from Bunny Fonts, which keeps no record of who asks. Google's would be
 * told about every visitor to every site. Only the ones a site uses are asked for.
 */
export const WEB_FONTS: Record<string, string> = {
  jost: "jost:400,600,700",
  familjen: "familjen-grotesk:400,600,700",
  dmsans: "dm-sans:400,600,700",
  space: "space-grotesk:400,600,700",
  playfair: "playfair-display:400,600,700",
  lora: "lora:400,600,700",
  fraunces: "fraunces:400,600,700",
  bebas: "bebas-neue:400",
  caveat: "caveat:400,600,700",
};

export const webFontUrl = (keys: string[]) =>
  `https://fonts.bunny.net/css?family=${keys.map((key) => WEB_FONTS[key]).join("|")}&display=swap`;

/** Shown in both the theme picker and the rich text toolbar. */
export const FONT_OPTIONS = [
  { value: "system", label: "Sans" },
  { value: "rounded", label: "Rounded" },
  { value: "verdana", label: "Verdana" },
  { value: "tahoma", label: "Tahoma" },
  { value: "futura", label: "Futura" },
  { value: "serif", label: "Georgia" },
  { value: "times", label: "Times" },
  { value: "palatino", label: "Palatino" },
  { value: "garamond", label: "Garamond" },
  { value: "mono", label: "Monospace" },
  { value: "courier", label: "Courier" },
  { value: "impact", label: "Impact" },
  { value: "comic", label: "Comic" },
  { value: "brush", label: "Brush Script" },
  { value: "jost", label: "Jost" },
  { value: "familjen", label: "Familjen Grotesk" },
  { value: "dmsans", label: "DM Sans" },
  { value: "space", label: "Space Grotesk" },
  { value: "playfair", label: "Playfair Display" },
  { value: "lora", label: "Lora" },
  { value: "fraunces", label: "Fraunces" },
  { value: "bebas", label: "Bebas Neue" },
  { value: "caveat", label: "Caveat" },
];

/** What a block is, including one from a newer version than this. */
export function blockDef(type: string): Pick<BlockDef, "name" | "icon" | "fields"> {
  return Object.hasOwn(BLOCKS, type)
    ? BLOCKS[type as BlockType]
    : { name: "Unknown block", icon: "?", fields: [] };
}

export function blockHtml(type: BlockType, props: BlockProps, theme: Theme): string {
  return BLOCKS[type].toHtml(props, theme);
}
