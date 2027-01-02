@AGENTS.md

# Sitebuilder

A visual website builder. You stack **blocks** on **pages**, style them in the side
panel, and get a real `.html` file out. Next.js 16 App Router, React 19, Tailwind 4,
TypeScript. A project is a `Site` object in localStorage, a `.json` file, or embedded inside
an exported page. Signing in is optional, and keeps a copy of the saved ones in Postgres.

`README.md` is the long form and explains *why* most of this is the way it is. Read the
section that covers whatever you're touching before changing it; several of the decisions
below cost real debugging to arrive at.

## Commands

```bash
npm run dev      # http://localhost:3000
npm run build    # production build
npm run lint     # eslint
npm run db:setup # create the account tables (safe to run again)
npx tsc --noEmit # typecheck — faster than a build for a quick check
```

There is no test suite. To check a rendering change, render it and look at it. `src/lib`
imports nothing but its own relative neighbours, so Node runs it directly with type
stripping — it only needs a hook to add the `.ts` the imports leave off:

```js
// hooks.mjs, registered with node:module's register()
export async function resolve(spec, ctx, next) {
  if (spec.startsWith(".") && !/\.(ts|tsx|mjs|js|json)$/.test(spec)) {
    try { return await next(spec + ".ts", ctx); } catch {}
  }
  return next(spec, ctx);
}
```

Then `exportHtml(site)` to a file and screenshot it headlessly:

```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --headless --disable-gpu --hide-scrollbars --window-size=1100,1700 \
  --screenshot=out.png "file:///path/to/page.html#some-page"
```

## The shape of it

```
src/lib/types.ts      Site → Page → Block, Theme, BlockDef, Field
src/lib/blocks.ts     the fifteen block types: fields, defaults, toHtml
src/lib/render.ts     siteCss / exportHtml / previewHtml
src/lib/bands.ts      what's behind a block, and which colours can be read on it
src/lib/sanitize.ts   sanitizeRich — the load-bearing safety boundary
src/lib/site.ts       migrate, slugs, ids, projectFromHtml
src/lib/templates.ts  the start-screen templates
src/lib/blocky.ts     the helper that needs no model; blockyWrites.ts has its words,
                      blockyKnows.ts what it says about the app
src/components/Editor.tsx   the whole app — state lives here
src/lib/inlineEditor.ts     runs *inside* the preview iframe, never in an export
src/lib/dragBlocks.ts       ditto — dragging blocks up and down the page
src/lib/dropPictures.ts     ditto — dropping a picture file on the page
src/lib/boxHandles.ts       ditto — dragging a button anywhere, to any size
src/lib/pictureHandles.ts   ditto — dragging a picture bigger or smaller
src/lib/shelf.ts      pictures somebody has looked at, for Blocky and Claude to choose from by name
src/lib/finish.ts     last touches on a site just written: big type, buttons, footers
src/lib/blockyDesigns.ts    colours and pictures for each sort of site Blocky writes
src/lib/aiNotes.ts    what Claude is told about a page, and carrying out its answer
src/lib/translating.ts what a translation left out, so it can be asked for
src/lib/pages.ts       renaming and deleting a page, for the editor and Blocky alike
src/lib/pastedPicture.ts    finding the picture in what was pasted
src/lib/kept.ts       older versions and deleted sites, in IndexedDB
src/lib/siteLock.ts   the password on a published page, kept on its first line
src/lib/history.ts    undo and redo; src/lib/merge.ts puts AI edits onto a changed page
src/app/api/…         ai/, publish/, site/, image/, check/,
                      auth/, account/, projects/, shares/, inbox/, messages/, visits/
```

`Editor.tsx` holds `site` state and passes it down; there is no store, no context for it,
and adding one is not an improvement anybody has asked for.

## Rules that are easy to break

**Everything that renders text goes through `sanitizeRich()`.** It's an allowlist, written
without the DOM on purpose so the editor, the export and Node all agree exactly. It runs
on the way in from the editor *and* again on the way out when rendering. A new block's
`toHtml` uses `richToHtml()` for rich fields and `esc()` / `escUrl()` for everything else —
never string-interpolate a prop straight into HTML.

**An address somebody typed is fetched with `fetchPublic()`**, never plain `fetch()`, whenever what comes
back is kept or shown. It's what stops the server being sent to private ones.

**Never rebuild the preview document while someone is typing in it.** Replacing `srcDoc`
throws the caret to the start. Edits arriving from the frame skip exactly one rebuild, and
selecting a block moves the outline by `postMessage` rather than re-rendering.

**Every rebuild is a new frame, in `PreviewFrame`.** Changing `srcDoc` on a frame that's already
there adds a step to the browser's history, and Back stops leaving the editor.

**The preview is sandboxed and the app cannot reach into it.** The two halves talk by
`postMessage`: `sb:edit`, `sb:sel`, `sb:move`, `sb:box`, `sb:size`, `sb:history`, `sb:key`, `sb:ready`, `sb:file`, `sb:paste` and `sb:rate` come out, `sb:cmd` and `sb:rated` go in.
`allow-popups` and `allow-modals` are deliberately not granted. Anything that drags must
bracket itself with `sb:dragging`, or the app will replace the document mid-drag and take
away the handle the pointer is holding.

**Opening a site is `openSite()`, changing one is `setSite()`.** `setSite()` adds to the undo
history; opening a different site through it would let ⌘Z bring the old one back over it.

**The preview's editor-only CSS comes after the site's own.** `[data-edit]` matches real
site elements — a button's text is edited in place, so the button *is* `[data-edit]` — and
at equal specificity the later rule wins. A preview-only rule that sets a visual property
(not just a cursor or an outline) must exclude what it would otherwise silently override;
this cost a bug where button corners worked in the export but never in the editor.

**Nothing uses browser-native UI.** `useDialog()` instead of `alert`/`confirm`, `<Tip>`
instead of `title=""`, `Select` instead of `<select>`, `ColorPicker` instead of
`<input type="color">`, and every input carries `autoComplete="off"`. There are no
`<form>` elements, so validation bubbles can't appear. The file picker and the download
flow are the only exceptions — an OS window can't be replaced.

**`sanitizeRich()` allows `<a>`, and that is the sharpest edge in the codebase.** `href`
only, through `safeHref()`, which strips control characters before testing the scheme
(`java\nscript:` is a working link in a browser); `http`/`https`/`mailto`/`tel`, fragments
and relative paths, nothing else. `class` is an allowlist of exactly one value,
`link-btn`. If you touch it, re-run the attack cases in the README's link section.

**The preview's scroll position lives in the app.** The frame reports it (`sb:scroll`) and
`previewHtml()` takes it back as an argument, because a sandboxed frame's `scrollY` can't
be read from outside. Anything that adds a new way to rebuild the document gets this for
free; anything that bypasses `previewHtml()` loses it.

**A published page is written with `storePage()` and read with `readPage()`.** Its first line may be a
password, and writing the page any other way takes that off and shows it to everybody.

**`public/sw.js` answers for the app's page and `/_next/static/`, and nothing else.** Published sites and
`/api` come from the same address, and a kept copy would outlive an edit, a password or taking it down.

**Saved sites go through `saveProject()`.** It marks a synced one as changed, which is what
sends it to the account. Writing to the list any other way loses the change at the next sync.
A route that changes an account's data checks `fromHere()` as well as `whoIs()`: published
pages are served from this host and run whatever script they like.

**A site can be somebody else's.** `project.team.owner` names them. Then this person never has the
page's key, can't publish, and `published` and `inbox` are the owner's: `writeCloud()` keeps them.
Their changes are merged by `mergeWhole()` from `base`, and arrive through `followSite()`.

**Check a page's key with `await keyMatches()`**, and hand one out with `currentKey()`. A page that was
handed over has a new key, so `editKeyFor(id)` alone is only right for a page that's just been made.

**A block's colours come from variables**, because `bands.ts` sets `--text`, `--muted`, `--link` and `--btn` again
for a block with something behind it. A new block that writes a colour out will be unreadable on some of them.
CSS that only some sites need goes in `extraCss()`, so the rest export exactly as they did.

**Dark mode is the palette turned over in `globals.css`.** Use the ordinary `white` and `slate`
classes and it works by itself; a new colour family needs its dark values adding there. Text
on a coloured button stays white only for the colours listed there.

**A theme goes into a stylesheet, so it goes through `cleanTheme()`**, and anything written into
a script goes through `inScript()`. Project files come from strangers.

**`migrate()` accepts anything** that was ever written to localStorage or a project file.
If you change the `Site` shape, teach `migrate` the old shape too; old projects and old
exported pages are still out there.

## Adding a block type

Add it to `BlockType` in `types.ts`, then to `BLOCKS` and `BLOCK_ORDER` in `blocks.ts` —
`fields`, `defaults()` and `toHtml`. Add it to `AiBlock` and `toWords()` in `aiPage.ts` too, or
Claude refuses any page that has one. The inspector builds itself from `fields`, so nothing
in `Inspector.tsx` needs touching. Mark editable text with `edit(o, "path")` so it can be
typed on the page; the path matches the prop (`"heading"`, `"items.0.title"`).

## Adding a template

Append to `TEMPLATES` in `templates.ts`. `b()` starts from a block's defaults and `theme()`
from the default theme, so you write only what differs. Thumbnails are the template
actually rendered in a shrunken iframe, so there's nothing to regenerate.

## Blocky, and Claude behind it

`askBlocky()` answers what it's sure of with ordinary code, and `BlockyChat.tsx` sends the rest to
Claude. A pattern in `blocky.ts` must match a **whole** piece of a request; one that matches part
of it will do the wrong thing confidently. `blockyHears.ts` is the looser one, for when there is no
Claude: it turns clues into requests `blocky.ts` knows. Try changes to it on messy, lower-case messages. What Claude is told about blocks is generated from
`BLOCKS`, so a new option needs nothing, but a new block needs a line in `WORDS` in `aiPage.ts`.
If the app changes, change what `blockyKnows.ts` says about it.

Neither of them can see a picture, so neither may use one nobody has looked at: they pick a name from
`shelf.ts`. Look at a picture before adding it there. What can be worked out without seeing the page
(sizes, where a button goes, the footer) belongs in `finish.ts`, not in the prompt.

Two routes — `api/ai/page` (write a site from a description) and `api/ai/edit` (change the
site, starting from the page on screen). Both use `@anthropic-ai/claude-agent-sdk`, **not** the API SDK: a Pro or
Max plan includes an Agent SDK credit but not API access, so this spends credit rather than
becoming a bill.

- Locally it uses the login already on the machine. Deployed it needs
  `CLAUDE_CODE_OAUTH_TOKEN` (from `claude setup-token`) and stays off without one.
- The SDK is `await import()`ed inside the availability guard, so its megabytes stay out of
  the deployed bundle.
- The public site is rationed by `aiBudget.ts` — a daily dollar cap counted from what the
  SDK reports each run actually cost. Local runs are not rationed.
- **Every token is paid for.** `askClaude.ts` is the one place that calls Claude: a small model on
  low effort. `aiNotes.ts` sends notes on the page, not the page, and takes back only changes.
  Before adding a line to either prompt, ask what it saves, and send it only when it could matter.
- Anything cut short in the notes ends in `[…]`, and must never be written back to a block.
- Claude can change any page: `3` is a block on the open one, `"menu/3"` on another. `showMore()` stops it
  changing one it hasn't been shown. It never opens or publishes anything: it offers a button (`WINDOWS`).
- Replies are read by `jsonIn()`, checked with zod, and carried out by `applyChanges()`, which
  leaves whatever wasn't mentioned as the same object. A field Claude invents is ignored.
- The edit route is **stateless on purpose**: every message is about the page as it stands, so
  hand-typed changes count and the conversation can't drift from the screen.

## Hosting and publishing

`api/site` puts a page in Vercel Blob under `sites/<id>.html`, served back through
`app/site/[id]`. The key that proves you made a site is an HMAC of its id
(`SITE_EDIT_SECRET`), derived rather than stored. `api/publish/vercel` and
`api/publish/github` push to those hosts with a token the user pastes.

Env (`.env.local`, pulled with `vercel env pull`): `BLOB_READ_WRITE_TOKEN`,
`SITE_EDIT_SECRET`; for accounts `DATABASE_URL`, `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID` and
`GOOGLE_CLIENT_SECRET` (all four, or there's no sign-in); optionally `SITE_HOST`, `CLAUDE_CODE_OAUTH_TOKEN` and `AI_DAILY_LIMIT_USD`.

## Writing style

Commit subjects say what changed in plain words, in the imperative, with no prefix tag —
"Stop headings floating away from their own text", not "fix(blocks): heading margin".
Comments explain why, not what, and the README's voice is the house voice: plain, specific,
and willing to admit what surprised its author.
