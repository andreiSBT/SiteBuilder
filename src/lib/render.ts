import { BAND_CSS, EDGE_CSS, bandOf } from "./bands";
import { BLOCKS, FONT_STACKS, WEB_FONTS, cleanTheme, esc, escUrl, normalizeUrl, webFontUrl } from "./blocks";
import { boxHandlesScript } from "./boxHandles";
import { pictureHandlesScript } from "./pictureHandles";
import { blockDragScript } from "./dragBlocks";
import { dropPicturesScript } from "./dropPictures";
import { inlineEditorScript } from "./inlineEditor";
import { richToText } from "./sanitize";
import { reachesOwner, showsAverage, showsComments, VALID_INBOX } from "./site";
import type { Page, Site } from "./types";

/** A value written into a script, where "</script>" would end it early. */
const inScript = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");

/** Is a page this colour already dark? Anything but #rgb or #rrggbb counts as no. */
function isDark(color: string): boolean {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color)?.[1];
  if (!hex) return false;
  const parts = hex.length === 3 ? [...hex].map((c) => c + c) : hex.match(/../g)!;
  const [r, g, b] = parts.map((part) => parseInt(part, 16));
  return r * 0.299 + g * 0.587 + b * 0.114 < 90;
}

/** Which kind of dark mode a site has. One that's dark already has no use for it. */
export const nightOf = (site: Site) => (isDark(cleanTheme(site.theme).bg) ? undefined : site.night);

/** Set on the page by its own script, when visitors have a button for it. */
const DARK_NOW = '[data-look="dark"]';

/**
 * The same page after dark. The accent is kept where it's a background, since
 * the words on it are white; where it's the words, it's lightened to be read.
 */
function nightCss(night: Site["night"]): string {
  const root = night === "button" ? `:root${DARK_NOW}` : ":root";
  // :where() adds no weight, so a rule wins or loses here as it does by day.
  const within = night === "button" ? `:where(${DARK_NOW}) ` : "";
  const accented = [
    "a:not(.btn, .link-btn, .nav-brand, [data-nav])",
    ".btn--outline",
    ".btn--soft",
    ".btn--link",
    '.site-nav nav a[aria-current="page"]',
    ".faq__q::after",
  ].map((selector) => within + selector);
  const rules = `${root} { color-scheme: dark; --bg: #12141a; --text: #e9ebf0; --muted: #a5adbb; }
${accented.join(", ")} { color: color-mix(in srgb, var(--accent) 55%, #fff); }`;
  return night === true ? `\n@media (prefers-color-scheme: dark) {\n${rules}\n}` : `\n${rules}`;
}

const LOOK_BUTTON_CSS = `
.look-btn { display: grid; place-items: center; width: 36px; height: 36px; padding: 0; border: 0; border-radius: 50%; background: transparent; color: var(--muted); cursor: pointer; }
.look-btn:hover { background: color-mix(in srgb, var(--text) 8%, transparent); color: var(--text); }
.look-btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.look-btn svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.look-btn--alone { position: absolute; top: 12px; right: 12px; z-index: 9; }
.look-btn .sun, ${DARK_NOW} .look-btn .moon { display: none; }
${DARK_NOW} .look-btn .sun { display: block; }`;

/** A moon by day and a sun by night: what pressing it gets you. */
const lookButton = (alone: boolean) =>
  `<button type="button" class="look-btn${alone ? " look-btn--alone" : ""}" aria-label="Dark mode" aria-pressed="false" data-look-btn>` +
  `<svg class="moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/></svg>` +
  `<svg class="sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg></button>`;

/**
 * In the head, so a dark page is never seen light first. It starts as the
 * visitor's device is, or as they left it. A page on a Sitebuilder link is
 * sandboxed and can't remember, so there it's always the device.
 */
const LOOK_FIRST = `<script>
(function () {
  var look = null;
  try { look = localStorage.getItem("site-look"); } catch (e) {}
  if (look ? look === "dark" : matchMedia("(prefers-color-scheme: dark)").matches) document.documentElement.dataset.look = "dark";
})();
</script>
`;

const LOOK_SCRIPT = `<script>
(function () {
  var root = document.documentElement;
  var button = document.querySelector("[data-look-btn]");
  function say() { button.setAttribute("aria-pressed", root.dataset.look === "dark"); }
  button.addEventListener("click", function () {
    var look = root.dataset.look === "dark" ? "light" : "dark";
    root.dataset.look = look;
    try { localStorage.setItem("site-look", look); } catch (e) {}
    say();
  });
  say();
})();
</script>
`;

/** The stylesheet that ships with every exported site. */
export function siteCss(site: Site): string {
  const t = cleanTheme(site.theme);
  const font = FONT_STACKS[t.font] ?? FONT_STACKS.system;
  // Headings fall back to the body font, which is what "" means.
  const headingFont = FONT_STACKS[t.headingFont] ?? font;
  const pad = Math.min(80, Math.max(4, Number(t.spacing) || 28));
  const leading = Math.min(260, Math.max(100, Number(t.lineHeight) || 160)) / 100;
  const logoHeight = Math.min(120, Math.max(16, Number(site.logoHeight) || LOGO_HEIGHT));
  return `:root {
  --accent: ${t.accent};
  --bg: ${t.bg};
  --text: ${t.text};
  --muted: ${t.muted};
  --radius: ${t.radius}px;
  --width: ${t.maxWidth}px;
  --pad: ${pad}px;
  --heading-font: ${headingFont};
}
* { box-sizing: border-box; }
body {
  margin: 0;
  font-family: ${font};
  background: var(--bg);
  color: var(--text);
  line-height: ${leading};
  -webkit-font-smoothing: antialiased;
}
main { max-width: var(--width); margin: 0 auto; padding: 0 24px; }
.block { padding: var(--pad) 0; }
/*
 * A heading belongs to what comes after it. With the same padding as every
 * other block it sits marooned halfway between the two, and the page reads as
 * a list of unrelated things rather than sections.
 */
.block--heading { padding-bottom: 2px; }
.block--heading > h2 { margin-bottom: 0; }

h1, h2, h3, h4 { font-family: var(--heading-font); line-height: 1.2; margin: 0 0 12px; text-wrap: balance; }
h1 { font-size: clamp(32px, 6vw, 52px); letter-spacing: -0.02em; }
h2 { font-size: clamp(24px, 4vw, 32px); letter-spacing: -0.01em; }
h3 { font-size: 20px; }
h4 { font-size: 17px; }
p { margin: 0 0 16px; text-wrap: pretty; }
.prose p:last-child { margin-bottom: 0; }
a { color: var(--accent); }

.hero { padding: 56px 0 52px; }
.hero h1 { margin-bottom: 0; }
.hero .lead {
  font-size: clamp(17px, 2.2vw, 20px);
  color: var(--muted);
  max-width: 34em;
  margin: 14px auto 0;
}
/* The line is narrower than the hero, so it has to be put on the same side as its words. */
.hero[style*="text-align:left"] .lead { margin-left: 0; }
.hero[style*="text-align:right"] .lead { margin-right: 0; }
.hero__inner { width: 100%; }
.hero--compact { padding: 32px 0 28px; }
.hero--tall { padding: 96px 0 92px; }
/*
 * A hero told to fill the screen centres its contents vertically. The inner
 * wrapper is what stops a flex column stretching the button to full width.
 */
.hero--screen { min-height: 78vh; display: flex; flex-direction: column; justify-content: center; }
.hero--tint { background: color-mix(in srgb, var(--accent) 8%, transparent); border-radius: var(--radius); padding-inline: 32px; margin-top: 24px; }
.hero--gradient { background: linear-gradient(135deg, color-mix(in srgb, var(--accent) 18%, transparent), transparent 70%); border-radius: var(--radius); padding-inline: 32px; margin-top: 24px; }

.btn {
  display: inline-block;
  margin-top: 22px;
  padding: 12px 22px;
  border-radius: calc(var(--radius) * 0.7);
  background: var(--accent);
  color: #fff;
  font-weight: 600;
  text-decoration: none;
  border: 2px solid var(--accent);
  transition: opacity .15s ease, transform .15s ease;
}
/* The nudge lives in --bx / --by so the hover lift can add to it rather than
   replace it: a transform written inline would lose to this rule the moment
   the pointer arrived. */
.btn { transform: translate(var(--bx, 0px), var(--by, 0px)); }
.btn:hover { opacity: .9; transform: translate(var(--bx, 0px), calc(var(--by, 0px) - 1px)); }
.btn--outline { background: transparent; color: var(--accent); }
.btn--soft {
  background: color-mix(in srgb, var(--accent) 14%, transparent);
  color: var(--accent);
  border-color: transparent;
}
.btn--link {
  background: transparent;
  border-color: transparent;
  color: var(--accent);
  text-decoration: underline;
  text-underline-offset: 4px;
}
.btn--square { border-radius: 0; }
.btn--rounded { border-radius: 10px; }
.btn--pill { border-radius: 999px; }
.btn--small { padding: 8px 16px; font-size: 14px; }
.btn--large { padding: 16px 32px; font-size: 18px; }
.btn--wide { min-width: 260px; text-align: center; }
.btn--full { display: block; width: 100%; text-align: center; }
/* After the sizes, so a link-shaped button keeps its words flush with the text. */
.btn.btn--link { padding-inline: 0; }
.btn.btn--link:hover { transform: none; }

/* A few words inside a paragraph, made to look like a button. Padding is
   tighter than a real .btn so it doesn't shove the lines apart. */
.link-btn {
  display: inline-block;
  padding: 3px 14px;
  border-radius: calc(var(--radius) * 0.7);
  background: var(--accent);
  color: #fff;
  font-weight: 600;
  text-decoration: none;
}
.link-btn:hover { opacity: .9; }

.figure { margin: 0; }
.figure img { display: block; width: 100%; height: auto; }
.figure--rounded img { border-radius: var(--radius); }
figcaption { margin-top: 8px; font-size: 14px; color: var(--muted); text-align: center; }

.grid { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); }
.grid--1 { grid-template-columns: 1fr; }
.grid--2 { grid-template-columns: repeat(2, 1fr); }
.grid--3 { grid-template-columns: repeat(3, 1fr); }
.grid--4 { grid-template-columns: repeat(4, 1fr); }
.card {
  padding: 20px;
  border: 1px solid color-mix(in srgb, var(--text) 12%, transparent);
  border-radius: var(--radius);
  background: color-mix(in srgb, var(--text) 3%, transparent);
}
.cards--outline .card { background: none; }
.cards--shadow .card {
  border-color: transparent;
  background: var(--bg);
  box-shadow: 0 8px 24px color-mix(in srgb, var(--text) 12%, transparent);
}
.cards--plain .card { border: 0; background: none; padding: 0; }
.card__icon { font-size: 28px; margin-bottom: 8px; }
.card h3 { margin-bottom: 6px; }
.card p { margin: 0; color: var(--muted); font-size: 15px; }

.gallery { display: grid; }
.gallery--2 { grid-template-columns: repeat(2, 1fr); }
.gallery--3 { grid-template-columns: repeat(3, 1fr); }
.gallery--4 { grid-template-columns: repeat(4, 1fr); }
.gallery img { display: block; width: 100%; object-fit: cover; border-radius: var(--radius); }
.gallery__empty { display: grid; place-items: center; border: 2px dashed color-mix(in srgb, var(--text) 20%, transparent); border-radius: var(--radius); color: var(--muted); font-size: 14px; }

.prices { list-style: none; margin: 0; padding: 0; }
.prices li { display: flex; justify-content: space-between; align-items: baseline; gap: 20px; padding: 12px 0; border-bottom: 1px solid color-mix(in srgb, var(--text) 12%, transparent); }
.prices li:last-child { border-bottom: 0; }
.prices__name { font-weight: 600; }
.prices__detail { display: block; font-size: 15px; color: var(--muted); }
.prices__price { flex-shrink: 0; font-variant-numeric: tabular-nums; font-weight: 600; }

.faq__item { border-bottom: 1px solid color-mix(in srgb, var(--text) 12%, transparent); }
.faq__q { display: flex; justify-content: space-between; gap: 16px; padding: 14px 0; font-weight: 600; list-style: none; }
.faq__q::-webkit-details-marker { display: none; }
.faq__q::after { content: "+"; color: var(--accent); font-weight: 400; font-size: 1.3em; line-height: 1.2; }
summary.faq__q { cursor: pointer; }
[open] > .faq__q::after { content: "\u2212"; }
.faq__a { padding-bottom: 16px; color: var(--muted); }

.video { position: relative; display: grid; place-items: center; aspect-ratio: 16 / 9; overflow: hidden; border-radius: var(--radius); background: color-mix(in srgb, var(--accent) 22%, #111); text-decoration: none; }
.video img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.video__play { position: relative; display: grid; place-items: center; width: 68px; height: 68px; padding-left: 5px; border-radius: 50%; background: var(--accent); color: #fff; font-size: 24px; transition: transform .15s ease; }
.video:hover .video__play { transform: scale(1.06); }
.video__empty { position: absolute; bottom: 18px; color: #fff; font-size: 14px; }

.form { display: grid; gap: 14px; max-width: 34em; }
.form__intro { color: var(--muted); }
.field { display: grid; gap: 6px; font-size: 15px; font-weight: 500; }
.field input, .field textarea {
  width: 100%;
  padding: 10px 12px;
  font: inherit;
  font-weight: 400;
  color: var(--text);
  background: color-mix(in srgb, var(--text) 3%, var(--bg));
  border: 1px solid color-mix(in srgb, var(--text) 22%, transparent);
  border-radius: calc(var(--radius) * 0.6);
}
.field textarea { resize: vertical; }
.field input:focus, .field textarea:focus { outline: 2px solid var(--accent); outline-offset: 1px; }
.form .btn { justify-self: start; margin-top: 4px; font: inherit; font-weight: 600; cursor: pointer; }
.form .btn:disabled { opacity: .6; cursor: default; }
.form__note { margin: 0; }
.form__privacy { margin: 0; font-size: 13px; color: var(--muted); }
/* For spam programs to fill in. Off the page rather than hidden, which they check for. */
.form__trap { position: absolute; left: -9999px; }
.form--sent > :not(.form__note) { display: none; }

.spacer { width: 100%; display: flex; align-items: center; }
.spacer--full::before,
.spacer--short::before,
.spacer--dots::before {
  content: "";
  flex: 1;
  border-top: 1px solid color-mix(in srgb, var(--text) 16%, transparent);
}
.spacer--short::before { flex: 0 0 120px; margin: 0 auto; }
.spacer--dots::before { border-top-style: dotted; border-top-width: 2px; }

.site-footer {
  margin-top: 24px;
  border-top: 1px solid color-mix(in srgb, var(--text) 12%, transparent);
  color: var(--muted);
  font-size: 14px;
  text-align: center;
}
/*
 * At the bottom of the screen when the page doesn't reach it. The page is
 * stretched to the height of the window, and a sticky footer that wants to be a
 * whole window down goes as far as the page lets it: to the end. Making the
 * page a column with an auto margin would do it too, but would stop the space
 * between every other pair of blocks from overlapping as it does now.
 */
body:has(.page:not([hidden]) .site-footer--bottom) { display: flex; flex-direction: column; min-height: 100vh; min-height: 100dvh; }
body:has(.page:not([hidden]) .site-footer--bottom) > main { flex: 1 0 auto; width: 100%; display: flex; flex-direction: column; }
body:has(.page:not([hidden]) .site-footer--bottom) .page:not([hidden]) { flex: 1 0 auto; }
.page > .site-footer--bottom:last-child,
.page > :has(> .site-footer--bottom):last-child { position: sticky; top: 100vh; }
.site-footer p { margin-bottom: 8px; }
.footer-links { display: flex; gap: 16px; justify-content: center; flex-wrap: wrap; }

.site-nav {
  border-bottom: 1px solid color-mix(in srgb, var(--text) 10%, transparent);
  background: color-mix(in srgb, var(--bg) 88%, transparent);
  position: sticky;
  top: 0;
  backdrop-filter: blur(8px);
  z-index: 10;
}${site.navScrolls ? "\n.site-nav { position: static; }" : ""}
.nav-inner {
  max-width: var(--width);
  margin: 0 auto;
  padding: 12px 24px;
  display: flex;
  align-items: center;
  gap: 20px;
  flex-wrap: wrap;
}
.nav-brand { font-weight: 700; text-decoration: none; color: var(--text); margin-right: auto; }${
    logoOnPage(site)
      ? `
.nav-brand { display: flex; align-items: center; gap: 10px; min-width: 0; }
.nav-brand img { display: block; height: ${logoHeight}px; width: auto; max-width: 100%; min-width: 0; object-fit: contain; object-position: left; }`
      : ""
  }
.site-nav nav { display: flex; gap: 18px; flex-wrap: wrap; margin-left: auto; }
.site-nav nav a {
  text-decoration: none;
  color: var(--muted);
  font-size: 15px;
  font-weight: 500;
  padding-bottom: 2px;
  border-bottom: 2px solid transparent;
}
.site-nav nav a:hover { color: var(--text); }
.site-nav nav a[aria-current="page"] { color: var(--accent); border-bottom-color: var(--accent); }

@media (max-width: 760px) {
  /* Four across is unreadable on a phone whatever the page is told to do. */
  .grid--3, .grid--4 { grid-template-columns: repeat(2, 1fr); }
  .gallery--4 { grid-template-columns: repeat(2, 1fr); }
}
@media (max-width: 600px) {
  .block { padding: calc(var(--pad) * 0.8) 0; }
  .hero { padding-block: 40px 32px; }
  .hero--tint, .hero--gradient { padding-inline: 20px; }
  .hero--screen { min-height: 70vh; }
  .grid--2, .grid--3, .grid--4 { grid-template-columns: 1fr; }
  .gallery--3 { grid-template-columns: repeat(2, 1fr); }
  .nav-inner { padding: 10px 16px; gap: 12px; }
}${extraCss(site)}`;
}

const REVIEW_CSS = `
.review--center { text-align: center; }
.review--right { text-align: right; }
.stars-link { text-decoration: none; }
.stars { display: inline-block; margin: 0 -4px 10px 0; color: #f0a500; font-size: 34px; line-height: 1; letter-spacing: 4px; }
.stars--accent { color: var(--accent); }
.review__links { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 20px; }
.review__links .btn { margin: 0; }
.review--center .review__links { justify-content: center; }
.review--right .review__links { justify-content: flex-end; }`;

const RATE_CSS = `
.rate { max-width: 26em; margin-top: 14px; text-align: left; }
.review--center .rate { margin-inline: auto; }
.review--right .rate { margin-left: auto; }
.rate__average { margin: 10px 0 0; color: var(--muted); }
.rate__average b { color: var(--text); }
.rate__said { margin-top: 28px; }
.rate__said h3 { margin: 0 0 12px; font-size: 20px; }
.rate__said ul { display: grid; gap: 12px; max-width: 34em; margin: 0; padding: 0; list-style: none; text-align: left; }
.review--center .rate__said ul { margin-inline: auto; }
.review--right .rate__said ul { margin-left: auto; }
.rate__said li { padding: 14px 16px; border: 1px solid color-mix(in srgb, var(--text) 18%, transparent); border-radius: var(--radius); overflow-wrap: anywhere; }
.stars--said { color: #f0a500; letter-spacing: 2px; }
.rate__said--accent .stars--said { color: var(--link); }
.rate__said p { margin: 4px 0 0; white-space: pre-line; }
.rate__said small { display: block; margin-top: 6px; color: var(--muted); }
.rate__stars { display: flex; margin: 0 -5px; color: #f0a500; }
.review--center .rate__stars { justify-content: center; }
.review--right .rate__stars { justify-content: flex-end; }
.review--center .form__note { text-align: center; }
.review--right .form__note { text-align: right; }
.rate__stars.stars--accent { color: var(--link); }
.rate__star { position: relative; padding: 0 5px; font-size: 44px; line-height: 1.1; cursor: pointer; }
.rate__star input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
.rate__star:has(input) { color: color-mix(in srgb, currentColor 45%, transparent); }
.rate__stars:not(:hover) .rate__star:has(:checked), .rate__stars:not(:hover) .rate__star:has(~ .rate__star :checked),
.rate__star:hover, .rate__star:has(~ .rate__star:hover) { color: inherit; }
.rate__star:has(:focus-visible) { outline: 2px solid currentColor; outline-offset: 2px; border-radius: 6px; }
.rate__more { display: grid; gap: 14px; }
.rate:has([type=radio]):not(:has(:checked)) .rate__more { display: none; }`;

/** Rules for what only some sites have. The rest come out as they always did. */
function extraCss(site: Site): string {
  const blocks = site.pages.flatMap((page) => page.blocks);
  const some = (test: (block: Site["pages"][number]["blocks"][number]) => boolean) => blocks.some(test);
  const banded = some((b) => !!b.props.back && b.props.back !== "none");
  const worded = some((b) => (b.type === "image" && !!b.props.over && b.props.over !== "none") || (b.type === "split" && b.props.side === "over"));
  const edged = some((b) => b.props.edge === "yes");
  return [
    // First, so a band can still change the colour of what's in it.
    some((b) => b.type === "review") ? REVIEW_CSS : "",
    some((b) => b.type === "review" && reachesOwner(b)) ? RATE_CSS : "",
    banded || edged ? EDGE_CSS : "",
    edged ? WIDE_CSS : "",
    some((b) => b.type === "split") ? SPLIT_CSS : "",
    some((b) => b.type === "gallery") && /"caption":"[^"]/.test(JSON.stringify(blocks)) ? CAPTION_CSS : "",
    banded || worded ? BAND_CSS : "",
    worded ? OVER_CSS : "",
  ].join("");
}

const WIDE_CSS = `
.block--edge { padding-block: 0; }
/* It has no air of its own, so a heading over it would be sitting on it. The second is in the editor. */
.block--heading + .block--edge, .sb-pick:has(> .block--heading) + .sb-pick > .block--edge { margin-top: 28px; }
.figure--edge, .gallery--edge { margin-inline: calc(50% - 50vw); }
.gallery--edge img { border-radius: 0; }`;

const CAPTION_CSS = `
.gallery__item { position: relative; margin: 0; }
.gallery__item figcaption { text-align: left; }
.gallery__item figcaption p { margin: 0; }
.gallery--over figcaption { position: absolute; inset: auto 0 0; margin: 0; padding: 72px 20px 18px; color: #fff; font-size: 15px; line-height: 1.4; background: linear-gradient(transparent, rgb(0 0 0 / 0.78)); border-radius: 0 0 var(--radius) var(--radius); }
.gallery--over.gallery--edge figcaption { border-radius: 0; }
@media (max-width: 600px) {
  /* Two to a row leaves no room for words on them. */
  .gallery--over:has(figcaption) { grid-template-columns: 1fr; }
  .gallery--over:has(figcaption) img { aspect-ratio: 4 / 3 !important; }
}`;

/*
 * The picture and the words are in the same square of a grid, so whichever is taller
 * decides: on a phone the picture grows to hold the words instead of cutting them off.
 * Their size follows the picture's width and not the screen's, for one that's half a page.
 */
const OVER_CSS = `
.over { position: relative; display: grid; container-type: inline-size; }
.over > * { grid-area: 1 / 1; min-width: 0; }
.over > img { height: 100%; object-fit: cover; }
.over__none { min-height: 320px; background: #14181d; }
.over__words { position: relative; display: flex; flex-direction: column; justify-content: center; align-items: center; padding: clamp(18px, 6cqi, 64px); text-align: center; background: rgb(8 12 16 / var(--shade)); text-shadow: 0 1px 14px rgb(0 0 0 / 0.35); }
.over--top .over__words { justify-content: flex-start; }
.over--bottom .over__words { justify-content: flex-end; }
.over--left .over__words { align-items: flex-start; text-align: left; }
.over--right .over__words { align-items: flex-end; text-align: right; }
.over__words h2 { max-width: 100%; margin: 0; font-size: clamp(24px, 7cqi, 64px); line-height: 1.08; overflow-wrap: break-word; }
.over__words .prose { max-width: min(100%, 60ch); font-size: clamp(15px, 2.4cqi, 20px); }
.over__words h2 + .prose { margin-top: 12px; }
.over__words .btn { margin-top: 22px; text-shadow: none; }
.figure--rounded .over__words, .figure--rounded .over__none { border-radius: var(--radius); }
.figure--edge .over__words { padding-inline: max(24px, calc(50cqi - var(--width) / 2 + 24px)); }
.over--screen { min-height: clamp(380px, 46vw, 680px); }
.over--screen > img { position: absolute; inset: 0; }`;

const SPLIT_CSS = `
.split { display: grid; align-items: center; gap: clamp(24px, 5vw, 64px); grid-template-columns: minmax(0, var(--pic)) minmax(0, var(--words)); }
.split--right { grid-template-columns: minmax(0, var(--words)) minmax(0, var(--pic)); }
.split--right .split__pic { order: 1; }
.split__pic { margin: 0; }
.split__pic img { display: block; width: 100%; object-fit: cover; border-radius: var(--radius); }
.split__words h2 { font-size: clamp(28px, 4vw, 46px); }
/* The words keep to the page's column, and the picture has everything beyond it. */
.split--edge { --side: calc((min(var(--width), 100vw) - 48px) * var(--part) - 32px); padding-block: 0; align-items: stretch; gap: 64px; }
.split--edge.split--left { margin-left: calc(50% - 50vw); grid-template-columns: minmax(0, 1fr) var(--side); }
.split--edge.split--right { margin-right: calc(50% - 50vw); grid-template-columns: var(--side) minmax(0, 1fr); }
.split--edge .split__pic { position: relative; min-height: clamp(380px, 46vw, 680px); }
.split--edge .split__pic img { position: absolute; inset: 0; height: 100%; border-radius: 0; }
.split--edge .split__words { align-self: center; padding-block: var(--pad); }
@media (max-width: 760px) {
  .split.split { grid-template-columns: minmax(0, 1fr); gap: 24px; }
  .split .split__pic { order: 0; }
  .split--edge.split--edge { margin-inline: 0; gap: 0; }
  .split--edge .split__pic { margin-inline: calc(50% - 50vw); min-height: 72vw; }
}`;

/**
 * The web fonts a site uses, in its theme or on a few words of its own.
 * In the head, and only there when there are some.
 */
function fontTags(site: Site): string {
  const theme = cleanTheme(site.theme);
  const words = JSON.stringify(site.pages);
  const used = Object.keys(WEB_FONTS).filter((key) => {
    const name = FONT_STACKS[key].split(",")[0].replace(/'/g, "");
    return theme.font === key || theme.headingFont === key || new RegExp(`font-family:\\s*(?:'|&quot;|\\\\")?${name}\\b`, "i").test(words);
  });
  return used.length ? `<link rel="stylesheet" href="${esc(webFontUrl(used))}">\n` : "";
}

/** Send links that leave the site to a tab of their own. */
const inNewTabs = (html: string) =>
  html.replace(/<a (?![^>]*\starget=)(?=[^>]*href="https?:)/gi, '<a target="_blank" rel="noopener" ');

/** The blocks of one page. */
function pageBlocks(page: Page, site: Site, withIds: boolean): string {
  const theme = cleanTheme(site.theme);
  const drawn = page.blocks
    // One from a newer version than this: not drawn, but not lost either.
    .filter((block) => Object.hasOwn(BLOCKS, block.type))
    .map((block) => {
      const def = BLOCKS[block.type];
      const html = def.toHtml(block.props, site.theme, { edit: withIds });
      if (!withIds) return `      ${html}`;
      // The editor needs to know which element is which block, so it can be clicked.
      return `      <div data-block-id="${esc(block.id)}" class="sb-pick">${html}</div>`;
    });

  // Blocks that share what's behind them share one band, or a picture would
  // start again behind each of them.
  const out: string[] = [];
  let band: { open: string; close: string; inside: string[] } | null = null;
  const finish = () => {
    if (band) out.push(`${band.open}\n${band.inside.join("\n")}\n${band.close}`);
    band = null;
  };
  page.blocks
    .filter((block) => Object.hasOwn(BLOCKS, block.type))
    .forEach((block, i, all) => {
      const back = bandOf(block.props, theme);
      if (back !== "same") {
        finish();
        if (back) {
          const alone = all[i + 1]?.props.back !== "same";
          const flush = alone && block.props.edge === "yes" && !block.props.title;
          const cls = `band band--${back.kind}${back.kind === "soft" ? "" : " band--set"}${flush ? " band--flush" : ""}`;
          const src = back.photo && normalizeUrl(back.photo.src);
          // An <img> and not a CSS background: an address can't break out of it, and
          // the first one on a page is what a visitor is waiting to see.
          const picture = src
            ? `\n<img class="band__photo" src="${escUrl(src)}" alt=""${i ? ' loading="lazy"' : ""} style="object-position:50% ${back.photo!.place}">`
            : "";
          const shade = back.photo ? `;--shade:${back.photo.shade}` : "";
          band = { open: `      <div class="${cls}" style="${esc(back.style + shade)}">${picture}`, close: "      </div>", inside: [] };
        }
      }
      // "Same as above" with nothing above it is just the page.
      (band?.inside ?? out).push(drawn[i]);
    });
  finish();
  return out.join("\n");
}

export const LOGO_HEIGHT = 40;

/** The logo's address, or nothing if it hasn't got one that a picture can use. */
function logoUrl(site: Site): string {
  const url = normalizeUrl(site.logo);
  return /^(#|mailto:|tel:)/i.test(url) ? "" : url;
}

/** The same, where it's wanted on the pages themselves. */
const logoOnPage = (site: Site) => (site.logoHidden ? "" : logoUrl(site));

/** What's at the left of the bar: the logo, the name, both, or nothing. */
function brandHtml(site: Site): string {
  const logo = logoOnPage(site);
  if (!logo) return site.nameHidden ? "" : esc(site.title);
  // Said once: a screen reader would otherwise read the name twice.
  const alt = site.logoName ? "" : site.title || "Home";
  return `<img src="${esc(logo)}" alt="${esc(alt)}">${site.logoName ? `<span>${esc(site.title)}</span>` : ""}`;
}

/**
 * The bar across the top. The links are only there when there's more than one
 * page to move between, but a logo is worth a bar of its own.
 */
function navHtml(site: Site, activeSlug: string): string {
  const linked = site.nav && site.pages.length > 1;
  const button = nightOf(site) === "button";
  if (!site.pages.length) return "";
  // Not worth a bar of its own, so it sits in the corner.
  if (!linked && !logoOnPage(site)) return button ? `${lookButton(true)}\n` : "";
  const links = site.pages
    .map(
      (p) =>
        `<a href="#${esc(p.slug)}" data-nav="${esc(p.slug)}"${
          p.slug === activeSlug ? ' aria-current="page"' : ""
        }>${esc(p.name)}</a>`
    )
    .join("\n        ");
  const brand = brandHtml(site);
  return `<header class="site-nav">
    <div class="nav-inner">${
      brand
        ? `
      <a class="nav-brand" href="#${esc(site.pages[0].slug)}">${brand}</a>`
        : ""
    }${
        linked
          ? `
      <nav>
        ${links}
      </nav>`
          : ""
      }${button ? `\n      ${lookButton(false)}` : ""}
    </div>
  </header>
`;
}

/**
 * Every page lives in the one exported file, and the hash picks which is visible.
 *
 * Clicks on page links are handled directly rather than left to the browser:
 * inside a sandboxed preview frame the browser refuses the fragment navigation
 * and nothing happens at all. Handling it here means the same file behaves
 * identically in the preview and on a real host, and `location.hash` is still
 * updated when the browser allows it, so the back button keeps working.
 */
function routingScript(site: Site): string {
  if (site.pages.length < 2) return "";
  const first = inScript(site.pages[0].slug);
  return `<script>
(function () {
  var pages = Array.prototype.slice.call(document.querySelectorAll(".page"));

  function show(slug) {
    var target = document.getElementById(slug) || document.getElementById(${first});
    if (!target) return;
    pages.forEach(function (p) { p.hidden = p !== target; });
    Array.prototype.forEach.call(document.querySelectorAll("[data-nav]"), function (a) {
      if (a.dataset.nav === target.id) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
    if (target.dataset.title) document.title = target.dataset.title;
  }

  function currentSlug() {
    try {
      return decodeURIComponent(location.hash.slice(1)) || ${first};
    } catch (e) {
      return ${first};
    }
  }

  document.addEventListener("click", function (e) {
    var link = e.target.closest && e.target.closest('a[href^="#"]');
    if (!link) return;
    var slug = decodeURIComponent(link.getAttribute("href").slice(1));
    // Leave non-page anchors (like href="#") to behave normally.
    if (!slug || !document.getElementById(slug)) return;
    e.preventDefault();
    // In the editor's sandboxed preview the document is served from a blob URL,
    // and the browser refuses to navigate to it — so don't ask. Anywhere real
    // (http, https, file) the hash updates and the back button works.
    if (location.protocol !== "blob:" && currentSlug() !== slug) {
      try {
        location.hash = slug;
      } catch (err) {
        /* showing the page is what matters */
      }
    }
    show(slug);
    window.scrollTo(0, 0);
  });

  window.addEventListener("hashchange", function () {
    show(currentSlug());
    window.scrollTo(0, 0);
  });

  show(currentSlug());
})();
</script>
`;
}

/** The first words on the site worth showing somebody who hasn't opened it. */
function firstWords(site: Site): string {
  for (const block of site.pages[0]?.blocks ?? []) {
    const text = richToText(
      block.type === "hero" ? block.props.subheading : block.type === "text" ? block.props.text : ""
    );
    if (text) return text;
  }
  return "";
}

/** Search results cut off around here, so cut it at a word instead. */
function shorten(text: string, max = 160): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 0 ? cut.lastIndexOf(" ") : cut.length)}…`;
}

/**
 * What a search engine or a chat app shows about the site before anyone opens it.
 *
 * Anything left blank is taken from the page, because most people will never
 * fill these in and a bare link is what they'd get for it.
 */
function aboutTags(site: Site): string {
  const description = shorten(site.description?.trim() || firstWords(site));
  const pictureOf = ({ type, props }: Page["blocks"][number]) =>
    (props.back === "photo" && props.backPhoto) || ((type === "image" || type === "split") && props.src) || "";
  const image = normalizeUrl(site.shareImage?.trim() || site.pages[0]?.blocks.map(pictureOf).find(Boolean));
  const tags = [
    ...(site.unlisted ? [`<meta name="robots" content="noindex">`] : []),
    `<meta property="og:type" content="website">`,
    `<meta property="og:title" content="${esc(site.title)}">`,
  ];
  if (description) {
    tags.push(
      `<meta name="description" content="${esc(description)}">`,
      `<meta property="og:description" content="${esc(description)}">`
    );
  }
  // Whoever fetches this has no page to resolve a relative address against.
  if (/^https?:\/\//i.test(image)) {
    tags.push(
      `<meta property="og:image" content="${esc(image)}">`,
      `<meta name="twitter:card" content="summary_large_image">`
    );
  }
  // One emoji can be several characters long, so count what's seen instead.
  const typed = site.icon?.trim() ?? "";
  const icon = [...new Intl.Segmenter().segment(typed)][0]?.segment;
  if (icon) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y=".9em" font-size="90">${esc(icon)}</text></svg>`;
    tags.push(`<link rel="icon" href="data:image/svg+xml,${esc(encodeURIComponent(svg))}">`);
  } else if (logoUrl(site)) {
    tags.push(`<link rel="icon" href="${esc(logoUrl(site))}">`);
  }
  return tags.join("\n");
}

/** Part of the one below. Asking again after a rating skips the copy that's kept for a minute. */
const RATINGS_SCRIPT = `  function showRatings(again) {
    if (!to) return;
    fetch(to + (again ? "?after=" + Date.now() : ""), { credentials: "omit" }).then(function (response) {
      return response.json();
    }).then(function (found) {
      // Always as text: these are strangers' words.
      if (found.comments) Array.prototype.forEach.call(document.querySelectorAll("[data-said]"), function (box) {
        var list = box.querySelector("ul");
        list.textContent = "";
        found.comments.forEach(function (one) {
          var item = list.appendChild(document.createElement("li"));
          var add = function (tag, words) {
            var el = item.appendChild(document.createElement(tag));
            el.textContent = words;
            return el;
          };
          var stars = add("span", "★★★★★".slice(0, one.rating) + "☆☆☆☆☆".slice(one.rating));
          stars.className = "stars--said";
          stars.setAttribute("role", "img");
          stars.setAttribute("aria-label", one.rating + " / 5");
          add("p", one.text);
          if (one.name) add("small", one.name);
        });
        box.hidden = false;
      });
      if (!found.count) return;
      Array.prototype.forEach.call(document.querySelectorAll("[data-average]"), function (line) {
        line.querySelector("b").textContent = found.average.toFixed(1) + " / 5 (" + found.count + ")";
        line.hidden = false;
      });
    }).catch(function () {});
  }
  showRatings();
`;

/**
 * Sends a contact form, wherever the page has ended up.
 *
 * The address is written out in full because a downloaded page can be opened
 * from anywhere. `text/plain` is deliberate: a browser sends that to another
 * site without asking it first, and it's allowed from a sandboxed page.
 */
function formScript(site: Site, origin: string, preview: boolean): string {
  if (!site.pages.some((p) => p.blocks.some(reachesOwner))) return "";
  const rated = site.pages.some((p) => p.blocks.some((b) => b.type === "review" && reachesOwner(b)));
  const asks = showsAverage(site) || showsComments(site);
  const connected = !!site.inbox && VALID_INBOX.test(site.inbox);
  const to = inScript(connected ? `${origin}/api/inbox/${site.inbox}` : "");
  return `<script>
(function () {
  var to = ${to};
  var preview = ${preview};
${asks ? RATINGS_SCRIPT : ""}  Array.prototype.forEach.call(document.querySelectorAll("[data-form]"), function (form) {
    var button = form.querySelector("button");
    var note = form.querySelector("[role=status]");

    function say(words) {
      note.textContent = words;
      note.hidden = false;
    }

    function send() {
      if (button.disabled || !form.reportValidity()) return;
${rated && preview ? `      // The app asks whether it's meant, sends it, and says how it went.
      var star = form.querySelector("[type=radio]:checked");
      if (star) return parent.postMessage({
        type: "sb:rate", stars: +star.value, email: form.elements.email.value, message: form.elements.message.value, name: form.elements.name.value
      }, "*");
` : ""}      if (preview) return say("This is a preview, so nothing was sent.");
      if (!to) return say(form.dataset.failed);
      var message = {};
      Array.prototype.forEach.call(form.elements, function (el) {
        if (el.name${rated ? ' && (el.type !== "radio" || el.checked)' : ""}) message[el.name] = el.value;
      });
      button.disabled = true;
      note.hidden = true;
      fetch(to, {
        method: "POST",
        credentials: "omit",
        headers: { "Content-Type": "text/plain" },
        body: JSON.stringify(message)
      }).then(function (response) {
${rated ? `        if (response.status === 409) {
          form.classList.add("form--sent");
          return say(form.dataset.already || form.dataset.thanks);
        }
` : ""}        if (!response.ok) throw new Error(response.status);
        form.classList.add("form--sent");
        say(form.dataset.thanks);
${asks ? "        showRatings(true);\n" : ""}      }).catch(function () {
        // What they wrote is still there to try again with.
        button.disabled = false;
        say(form.dataset.failed);
      });
    }

${rated && preview ? `    if (form.classList.contains("rate")) window.addEventListener("message", function (e) {
      if (e.source !== parent || !e.data || e.data.type !== "sb:rated") return;
      form.classList.add("form--sent");
      say(e.data.result === "already" ? form.dataset.already : form.dataset.thanks);
${asks ? "      showRatings(true);\n" : ""}    });
` : ""}    button.addEventListener("click", send);
    form.addEventListener("submit", function (e) { e.preventDefault(); });
    form.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && e.target.tagName === "INPUT") { e.preventDefault(); send(); }
    });
  });
})();
</script>
`;
}

/** Marks the block of JSON that lets a finished page be opened again. */
export const PROJECT_TAG = "sitebuilder-project";

/**
 * The editable project, tucked into the page as inert data.
 *
 * Every "<" is escaped, so nothing inside a site's own text can close this tag
 * early and break out into the document.
 */
function embeddedProject(site: Site): string {
  const json = JSON.stringify(site).replace(/</g, "\\u003c");
  return `<script type="application/json" id="${PROJECT_TAG}">${json}</script>\n`;
}

/**
 * Preview-only. Hands any link that leaves the site up to the editor instead of
 * following it, so the preview can't navigate away from the site being built.
 */
const EXTERNAL_LINK_GUARD = `<script>
(function () {
  document.addEventListener("click", function (e) {
    var link = e.target.closest && e.target.closest("a[href]");
    if (!link) return;
    var href = link.getAttribute("href");
    // Page links are the router's job; everything else leaves the site.
    if (href.charAt(0) === "#") return;
    e.preventDefault();
    parent.postMessage({ type: "sb:external", href: href }, "*");
  });
})();
</script>
`;

/**
 * The finished, standalone HTML file — all pages in one document.
 *
 * `interactive: false` leaves out the routing script, for the thumbnails that
 * render with scripts disabled. They only ever show the first page, and without
 * this the blocked script logs an error in the console.
 *
 * `embedProject` tucks the editable project inside the finished page, so the
 * .html file can be opened again in the builder. It's invisible to visitors and
 * costs a couple of kilobytes — left out of the share link, where every
 * character shows up in the URL.
 *
 * `guardExternalLinks` is for the in-app preview only: a link that leaves the
 * site is reported to the editor, which asks before opening it. The real
 * exported file never includes this — visitors expect links to just work.
 *
 * `start` is the slug of the page to show when there's no script to switch to it.
 */
export function exportHtml(
  site: Site,
  opts: { interactive?: boolean; start?: string; guardExternalLinks?: boolean; embedProject?: boolean; origin?: string } = {}
): string {
  const interactive = opts.interactive !== false;
  const night = nightOf(site);
  const button = night === "button";
  // Where this builder is, for the parts of a page that call home.
  const origin = opts.origin ?? globalThis.location?.origin ?? "";
  const first = site.pages.find((page) => page.slug === opts.start) ?? site.pages[0];
  const pages = site.pages
    .map(
      (page) =>
        `    <section class="page" id="${esc(page.slug)}" data-title="${esc(
          `${site.title} · ${page.name}`
        )}"${page === first ? "" : " hidden"}>
${pageBlocks(page, site, false)}
    </section>`
    )
    .join("\n");

  return `<!doctype html>
<html lang="${esc(site.lang || "en")}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(site.title)}</title>
${aboutTags(site)}
${fontTags(site)}<style>
${siteCss(site)}${
    // Not on the home page's little pictures, which show what you made.
    night && (interactive || night === "always") ? nightCss(night) : ""
  }${button ? LOOK_BUTTON_CSS : ""}
</style>
${button && interactive ? LOOK_FIRST : ""}</head>
<body>
${navHtml(site, first?.slug ?? "")}<main>
${site.newTabs ? inNewTabs(pages) : pages}
</main>
${interactive ? routingScript(site) + (button ? LOOK_SCRIPT : "") + formScript(site, origin, !!opts.guardExternalLinks) : ""}${
    opts.guardExternalLinks ? EXTERNAL_LINK_GUARD : ""
  }${opts.embedProject ? embeddedProject(site) : ""}</body>
</html>
`;
}

/**
 * The same document, showing one page, plus the editor's click-to-select wiring.
 *
 * `scrollY` is where the frame was scrolled to when it was last replaced. The
 * app can't read it — the preview is sandboxed, so `contentWindow.scrollY` is
 * off limits — which is why the frame reports it and gets it handed back.
 */
export function previewHtml(
  site: Site,
  pageId: string,
  selectedId: string | null,
  scrollY = 0
): string {
  const page = site.pages.find((p) => p.id === pageId) ?? site.pages[0];
  if (!page) return "<!doctype html><html><body></body></html>";

  // The button is there to be seen; pressing it is for Preview and the real page.
  const night = nightOf(site);
  return `<!doctype html>
<html lang="${esc(site.lang || "en")}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(site.title)}</title>
${fontTags(site)}<style>
${siteCss(site)}${night === "always" ? nightCss(night) : ""}${night === "button" ? LOOK_BUTTON_CSS : ""}
/* The rounding is for the outlines, which follow it. A block has no background of its own. */
.sb-pick { position: relative; border-radius: 8px; }
.sb-pick:hover { outline: 1px dashed color-mix(in srgb, var(--accent) 35%, transparent); outline-offset: -1px; }
.sb-pick[data-selected="true"] { outline: 2px solid color-mix(in srgb, var(--accent) 60%, transparent); outline-offset: -2px; }
/* Grab here to move a block. Kept to the top-right corner, where left-aligned
   text almost never is, and only visible on the block you're pointing at. */
.sb-handle {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 22px;
  height: 22px;
  display: grid;
  place-items: center;
  border-radius: 6px;
  background: var(--accent);
  color: #fff;
  font-size: 11px;
  line-height: 1;
  cursor: grab;
  opacity: 0;
  transition: opacity 0.12s ease;
  box-shadow: 0 1px 3px rgb(0 0 0 / 0.25);
  user-select: none;
  /* Pointer events only — without this a touch drag scrolls the page instead. */
  touch-action: none;
  z-index: 5;
}
.sb-pick:hover > .sb-handle,
.sb-pick[data-selected="true"] > .sb-handle { opacity: 1; }
.sb-handle:active { cursor: grabbing; }
.rate__star:hover ~ .rate__star { opacity: 0.45; }
.sb-pick[data-dragging="true"] { opacity: 0.4; }
.sb-dropline {
  position: absolute;
  height: 3px;
  border-radius: 2px;
  background: var(--accent);
  pointer-events: none;
  z-index: 10;
}
.sb-dropline[hidden] { display: none; }
/* The box around a selected button: drag it anywhere, to any size. The frame
   is see-through to the pointer so the words underneath stay editable; only
   the handles themselves catch it. */
.sb-box { position: absolute; z-index: 8; pointer-events: none; }
.sb-box[hidden] { display: none; }
.sb-box::before {
  content: "";
  position: absolute;
  inset: -3px;
  border: 1px dashed color-mix(in srgb, var(--accent) 60%, transparent);
  border-radius: 4px;
}
.sb-bh {
  position: absolute;
  width: 12px;
  height: 12px;
  background: #fff;
  border: 2px solid var(--accent);
  border-radius: 3px;
  box-shadow: 0 1px 3px rgb(0 0 0 / 0.3);
  pointer-events: auto;
  touch-action: none;
}
.sb-bh--move {
  left: -20px;
  top: 50%;
  margin-top: -7px;
  border-radius: 50%;
  cursor: move;
}
.sb-bh--radius {
  right: -7px;
  top: -7px;
  background: var(--accent);
  border-radius: 50%;
  cursor: nesw-resize;
}
.sb-bh--width { right: -7px; top: 50%; margin-top: -6px; cursor: ew-resize; }
.sb-bh--size, .sb-bh--right { right: -7px; bottom: -7px; cursor: nwse-resize; }
.sb-bh--left { left: -7px; bottom: -7px; cursor: nesw-resize; }
.sb-bh--tall { left: 50%; bottom: -7px; margin-left: -6px; cursor: ns-resize; }
/* A fingertip is a lot bigger than these, so they can be caught from further off. */
@media (pointer: coarse) {
  .sb-handle { width: 34px; height: 34px; font-size: 16px; }
  .sb-bh::after { content: ""; position: absolute; inset: -5px -10px; }
}
.sb-size {
  position: absolute; left: 50%; bottom: 14px; transform: translateX(-50%);
  padding: 3px 9px; border-radius: 99px; background: #0f172a; color: #fff;
  font: 600 12px/1.5 system-ui, sans-serif; white-space: nowrap;
}
.sb-size[hidden] { display: none; }
/*
 * In the editor a button is something you drag, not something you press. The
 * hover lift moved it a pixel out from under the pointer, which took the hover
 * away, which put it back — a button under the cursor flickered on the spot,
 * and a button that had been dragged somewhere flickered against its handles.
 */
.field input, .field textarea { pointer-events: none; }
.btn { transition: none; }
.btn:hover { transform: translate(var(--bx, 0px), var(--by, 0px)); }
/* Text you can type straight into.
 *
 * The rounding is kept away from buttons: [data-edit] and .btn--pill have the
 * same specificity and this rule comes later, so a button's own corners lost
 * to it — you could pick Pill or Square, watch the preview ignore you, and
 * only find out it had worked when you exported the page. */
[data-edit] { cursor: text; }
[data-edit]:not(.btn) { border-radius: 3px; }
[data-edit]:hover { box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 22%, transparent); }
[data-edit]:empty::before {
  content: attr(data-placeholder);
  opacity: 0.4;
}
[data-edit]:focus {
  outline: none;
  box-shadow: 0 0 0 2px var(--accent);
}
/* Nor the tint, for the same reason: it left white words on white while you typed. */
[data-edit]:not(.btn):focus { background: color-mix(in srgb, var(--accent) 5%, transparent); }
.btn[data-edit]:focus { box-shadow: 0 0 0 2px var(--bg), 0 0 0 4px var(--accent); }
</style>
</head>
<body>
${navHtml(site, page.slug)}<main>
    <section class="page">
${pageBlocks(page, site, true)}
    </section>
</main>
${inlineEditorScript()}${dropPicturesScript()}${blockDragScript()}${boxHandlesScript()}${pictureHandlesScript()}<script>
(function () {
  /*
   * Put the page back where it was.
   *
   * Every change the frame didn't make itself replaces this document, and a
   * fresh document starts at the top — so changing a colour threw you back to
   * the top of a long page. The app hands the old position back in and the
   * frame reports every scroll, so the next rebuild knows where to land.
   */
  var startAt = ${Math.max(0, Math.round(scrollY)) || 0};
  var moved = false;
  if (startAt) window.scrollTo(0, startAt);
  // Pictures arriving later change the height, so aim again once — unless the
  // reader has by then scrolled somewhere of their own. Landing back where we
  // put it doesn't count as them moving, or this would never fire.
  window.addEventListener("load", function () {
    if (startAt && !moved) window.scrollTo(0, startAt);
  });

  var timer = null;
  window.addEventListener("scroll", function () {
    if (Math.abs(window.scrollY - startAt) > 2) moved = true;
    // Told on a timer rather than a frame: the app only needs the last value
    // before the next rebuild, and a frame callback never comes in a window
    // that isn't drawing.
    if (timer) return;
    timer = setTimeout(function () {
      timer = null;
      parent.postMessage({ type: "sb:scroll", y: window.scrollY }, "*");
    }, 120);
  });

  var selected = ${inScript(selectedId)};
  if (selected) {
    var el = document.querySelector('[data-block-id="' + CSS.escape(selected) + '"]');
    if (el) el.setAttribute("data-selected", "true");
  }
  document.addEventListener("click", function (e) {
    // Nothing inside the preview should navigate while you're editing.
    var link = e.target.closest("a");
    if (link) e.preventDefault();

    // Letting go of a handle counts as a click on it. It isn't in any block, so
    // the one just resized would be let go of too.
    if (e.target.closest(".sb-box")) return;

    // Clicking a nav link switches the page you're editing.
    var navLink = e.target.closest("[data-nav]");
    if (navLink) {
      parent.postMessage({ type: "sb:page", slug: navLink.dataset.nav }, "*");
      return;
    }

    var hit = e.target.closest("[data-block-id]");
    parent.postMessage({ type: "sb:select", id: hit ? hit.dataset.blockId : null }, "*");

    var star = e.target.closest(".rate__star");
    if (star) {
      var stars = Array.prototype.indexOf.call(star.parentNode.children, star) + 1;
      parent.postMessage({ type: "sb:rate", stars: stars, email: "", message: "", name: "" }, "*");
    }
  });

  // A single click selects the button so you can edit it; a double-click follows
  // it, the way it will behave for real. Preview mode does it on one click.
  document.addEventListener("dblclick", function (e) {
    var link = e.target.closest("a[href]");
    if (!link) return;
    e.preventDefault();
    var href = link.getAttribute("href");
    if (href.charAt(0) === "#") {
      parent.postMessage({ type: "sb:page", slug: href.slice(1) }, "*");
    } else {
      parent.postMessage({ type: "sb:external", href: href }, "*");
    }
  });

  // Drawn, scrolled and listening: the app can take the old frame away. Web fonts
  // are waited for, but not for long, or every change would flash in another font.
  var said = false;
  function ready() {
    if (said) return;
    said = true;
    parent.postMessage({ type: "sb:ready" }, "*");
  }
  if (document.querySelector('link[rel="stylesheet"]')) {
    document.body.getBoundingClientRect();
    document.fonts.ready.then(ready);
    setTimeout(ready, 700);
  } else ready();
})();
</script>
</body>
</html>
`;
}
