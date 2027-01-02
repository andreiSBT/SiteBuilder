# SiteBuilder

This is an app that makes building your own site way easier.

A visual website builder. You stack **blocks** (hero, text, image, cards…), style them
in the side panel, and export a finished `.html` file you can put on any host.

## Running it

```bash
npm run dev      # http://localhost:3000
npm run build    # production build
```

## Blocky

Blocky is the helper: a card on the home page that writes a site from a sentence, and a tab
in the editor that changes the page you're looking at. "Add a contact form", "make it dark
green", "move the questions up", "write a better headline". Every change comes with **Undo**.

There are two halves to it, and which one answers is the interesting part.

### The half that isn't a language model

`src/lib/blocky.ts` reads a request a piece at a time and does what it's sure of: adding,
moving and removing blocks, colours, fonts, layout, exact wording, and questions about the app
itself. It's ordinary code, so it's instant, it's free, and it works with nothing switched on.

It has two ways of listening. The first knows requests, like "move the questions up", and is
always the one to try. Being sure matters more than being clever. Every pattern has to account for the *whole* piece,
or "make the headline blue" would turn the site blue. What it can't follow comes back in
`missed`, and Claude gets it if there's a Claude.

If there isn't, `blockyHears.ts` has a go. Nobody types requests. They type "its too crowded i
cant breathe" and "take that photo off i hate it". I had 160 messages like that written, by
Claude pretending to be teenagers and café owners, and the first way of listening understood 11.
So the second listens for clues: something to do, a part of the page (going by what a block
*says* as well as what it is), and how they feel about it. It puts up with slang and typos,
remembers what "it" was, and gives a choice when it isn't sure. It got 121 of another 160 it had
never seen. It never runs when Claude is on, because a guess is a guess.

Doing the opposite is worse than doing nothing. The spelling corrector once read "ive deleted
all the photos" as "delete all the photos", and did. A word that's only a different ending of
one it knows is left alone now.

`src/lib/blockyWrites.ts` is where its words come from. It works out what sort of site this is
from the ones it knows, and has a few decent things to say about each. Sentences you wrote
yourself go in as they are. It states nothing it can't know, like a year or an award, and it
won't make up a customer's review: it leaves a gap and tells you.

### Building a whole site

"Make a website for a bakery called Olive & Rye", on the home page or in the chat, gets a finished
site: a few pages, its own colours, pictures, and buttons that go somewhere. "A page for" gets one page.
Claude writes it when there's a Claude, for about a third of a cent, and Blocky does when there isn't.
In the editor it takes the place of the one page that's there, and **Undo** brings that back. A site
with more pages than that is somebody's work, so only the page on screen is ever started again.

It used to be the same eight blocks down one white page. Claude had been told to stay away from pictures,
for a good reason: it can't see them, and the stand-ins were random landscapes. So now there's a shelf
(`src/lib/shelf.ts`) of about 130 that were each looked at first, all free to use, and both of
them choose by name. A surf school gets a wave. If nothing on it suits, Claude is told to use none.

What makes it look designed is mostly rules that need no judgement, so they're code and cost no words.
`src/lib/finish.ts` makes a short headline enormous and a long one less so, sends a button with nowhere to go
to the page with the form, gives every page the same footer, and puts some colour on a page with none.
It only touches sites that have just been written. Words a block came with, like "a short sentence that tells people what this
site is about", were turning up on finished pages whenever Claude left a subtitle out on purpose.
`UNSAID` in `aiPage.ts` is what stops that.

Blocky's own designs are in `src/lib/blockyDesigns.ts`, with three ways of arranging each. Some sorts come in
two, because a robotics club that opens with a rugby scrum is worse than one with no picture.

### The half that is

Anything that needs thought goes to Claude. If any part of a message does, all of it does, or
the two would each do half of something meant as one thing.

### Saying it in fewer words

It used to be sent the whole page, every option of every block and every fact about the app, and
to send the whole page back. Shortening a headline took five thousand tokens and cost six and a
half cents, so fifty cents a day was seven messages. Now `aiNotes.ts` boils it down:

- **Notes, not the page.** One numbered line a block. Long writing is cut short with `[…]`
  unless the message is about it, or the block is selected.
- **It asks for the rest.** If Claude needs a block it only saw the start of, it answers
  `{"read":[3]}` and is asked again with that one in full. If it hands the cut words back
  instead, that counts as asking: using them would lose the rest of somebody's paragraph.
- **The other pages by name only.** Each is listed with the kinds of block on it. Its words go along
  when the message names it or means every page, or when Claude asks with `{"read":["menu"]}`. If it
  changes a block it was never shown, that counts as asking too.
- **Changes, not a new page.** The answer is `{"set":{"1":{"heading":"…"}},"say":"…"}`, by block
  number. `applyChanges()` leaves every other block as the very same object.
- **Only what could matter.** A block's layout choices go along when the message is about how
  things look, and a fact from `blockyKnows.ts` when it matches the question.
- **A small model, told not to think for long.** It thinks before answering even when that's
  switched off, and that was most of the bill.

A message now takes about 3,500 tokens in and under a thousand out, for about a tenth of a cent.
About 700 of those are the Agent SDK's own, and there's no taking them out.

What each block is and every choice it has is still written **from the block definitions
themselves**. Add an option to a block and Claude knows about it.

It's **stateless on purpose**. Every message is about the page exactly as it stands, rather
than Claude remembering what it wrote last time — so anything you typed by hand in between
counts, and the conversation can't drift away from what's actually on screen.

You can keep typing while it thinks. The answer is about the page as it was when you asked,
so `mergeChange()` (`src/lib/merge.ts`) compares that site, Claude's version and the one on
screen, and carries over only what Claude changed. If you both changed the same words, yours
stay. **Undo** is the same merge backwards: it takes back what Blocky did and leaves
anything you've changed yourself.

The one thing it's told about the past is the last three messages and answers, clipped, which is
enough for "no, darker".

### What it can do

Blocks were all it knew, on the page in front of it. Now a block on another page is `"menu/2"`, and an
answer can have `pages` in it (new ones with their blocks, new names, a new order, which to open, which
to delete) and `settings` (the menu bar, dark colours, the language, the tab's emoji, the words for
search engines). `{"move":{"3":"contact/1"}}` takes a form to a page made in the same answer.
Renaming goes through `renamePage()` (`src/lib/pages.ts`), the same as doing it by hand, so buttons and
links follow the page.

It's told where everything in the app is, but it can't open, publish or save anything. It can put a
button under its answer that opens the right window (`WINDOWS` in `blockyKnows.ts`), so the pressing
is always done by a person.

Training it, here, means writing better notes and trying them. I gave it 46 messages the way people
write them ("i need a new page 4 opening hours n where we are") and checked the site afterwards, not
the answer. It got 42 the first time. What was wrong was worth knowing: it put one part of an answer
inside another, so `changesFrom()` moves it back; it said "here's the page" without opening it; it
promised to do the other pages later, and there is no later; and it translated a whole site without
saying what language it was now in, which `withLanguage()` does for it.

Text is sent with its formatting tags intact and comes back through `sanitizeRich()`, so a
word you bolded yourself stays bold through an edit that wasn't about it.

If Claude is off, or has spent its daily allowance, the home page doesn't say so and stop:
Blocky writes the site itself.

It could only ever change what it's told about, and for a while that left out the line of links in a
footer: it saw the small print above them and said, truthfully, that there was nothing else there. They
go along now as the footer's cards, and so does a video's address. A new kind of list in a block needs
adding to `siteToAiPage()`, `toWords()` and `listOf()`.

Asked for something on every page, it would write the block for the open one, stop, and say it had done
them all. So it can write a block once, with `"page":"*"`, and `applyChanges()` puts one on each. If an
answer still leaves pages out, `pagesMissed()` tells it which and it's asked once more.

Translating was the worst of it: the open page in French, the rest in English, and "everything is in
French now". What's missing from a translation can be counted, so `translating.ts` counts it, block by
block, down to the small words on the form, and asks for only those. Words that ought to stay as they
are, like a name, come back untouched. `translating()` in `aiNotes.ts` decides whether a message means the
whole site, and it's strict, because "add a French menu to the site" doesn't.

"Claude couldn't do that one" turned out, some of the time, to be Canva. `tools: []` takes away the
tools that come with the Agent SDK, but not the connectors on the login it's using, and on a machine
signed in to claude.ai those joined in whenever they loaded fast enough: fifty thousand tokens more, and
now and then it tried to use one instead of answering. `strictMcpConfig` keeps them out.

### On your subscription, not an API key

A **Claude Pro or Max plan doesn't include the API** — the API is billed separately
([why](https://support.claude.com/en/articles/9876003-i-have-a-paid-claude-subscription-pro-max-team-or-enterprise-plans-why-do-i-have-to-pay-separately-to-use-the-claude-api-and-console)).
But a plan *does* include a monthly **Agent SDK credit**, and that explicitly covers
third-party apps authenticating with your subscription
([docs](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan)).

So this uses `@anthropic-ai/claude-agent-sdk`, not the API SDK. Nothing to paste, no card,
and when the monthly credit runs out requests simply stop rather than quietly becoming a
bill.

### On the deployed site it waits for a token

The Agent SDK runs the Claude Code program as a separate process and signs in as *you*. On
your own machine it uses the login that's already there. Deployed, it needs
`CLAUDE_CODE_OAUTH_TOKEN`, which you get from `claude setup-token`; without one the route
answers `{ available: false }` and Blocky gets by on its own.

With one, every visitor is spending your credit. So `aiBudget.ts` stops the lot at $0.50 a
day (`AI_DAILY_LIMIT_USD` changes that) and each visitor at forty messages.

The token wasn't enough by itself, which I only found by looking at what gets deployed. npm
keeps the program in a package per platform, and the SDK works out which one while it runs,
so the build couldn't see it and left it behind. `outputFileTracingIncludes` in
`next.config.ts` puts the Linux one back. It is about 230 MB.

### What comes back is not trusted

Claude returns JSON, which is parsed, checked against a zod schema, and mapped onto real
blocks with the builder's own defaults — so a field it invents is ignored rather than
becoming a block. Every string still goes through `sanitizeRich()`, exactly like text typed
by hand, and for a page written from nothing the block count and string lengths are capped.
An edit isn't capped: the caps used to apply there too, and asking for a shorter headline
quietly cut a long page down to fourteen blocks.

## The home page and the editor

The address by itself is the home page, and `#edit` is the editor, so Back goes from one to
the other and a reload stays where it was. It's all still one component holding one site; only
what's drawn changes. The home page is what the server sends, so there's something to read
before any script runs, and the script in the page's head hides it from somebody on their way
to the editor. **Settings** can make the bare address go straight to the last site.

Back only works because every rebuild of the preview is a new frame (`PreviewFrame`). Giving
the same frame a new document is a navigation as far as the browser is concerned, so three
edits used to put three old previews between you and the home page. The old frame stays on top
until the new one says `sb:ready`, or every change would blink. And nothing is built while the
home page is showing: a document replaced while it was still loading sometimes left a preview
that looked right and ignored every click.

The toolbar keeps what's used all the time: undo, redo, phone size, Preview and Publish.
Everything else is behind the dots, which get a red spot when there's a message waiting.

### As an app

Sitebuilder can be installed, on a phone or a computer: it gets an icon and opens with no browser
around it. **Install the app** is in the ⋯ menu, in Settings and at the foot of the home page, and goes
away once it's done. Chrome and Edge let a button do it (`install.ts`). An iPhone doesn't, so there
`InstallDialog.tsx` says which buttons to press. An installed app on an iPhone also has storage of its
own and starts empty, so it says how to bring your sites.

`public/sw.js` is what opens it with no internet. It keeps the app's one page and the files that page
asks for, and always tries for a newer one first. Published sites come from the same address, so it's
written to leave everything else alone: a kept copy of somebody's page would go on being shown after
they'd changed it, put a password on it or taken it down. It's only there in a production build.

### On a phone

The panels either side of the page take 528 pixels, and a phone has about 390, so the page being
edited used to get nothing. Under 1024px wide they come up one at a time instead, from a bar along
the bottom: **Pages**, **Add**, **Block**, **Theme** and **Blocky**. On a tablet, or a phone on its
side, the panel sits beside the page. On a phone held upright it takes the lower half, so you can
watch a colour change while you change it. The X, or the same button again, puts it away. They're the
same two `<aside>`s as on a wide screen, shown and hidden in CSS, and `sheet` in `Editor.tsx` says which.

Tapping a block doesn't open its panel, because a tap is also how you start typing, and the page
would halve under the keyboard. The **Block** button gets a dot instead.

A finger can't hover, and a few things only turned up when something did: rename, copy and delete
in the lists, and on your sites. They're always there on a touchscreen, and bigger. The toolbar for
words goes *under* them on a phone, in two rows, because the phone puts its own Copy and Paste on
top. Text boxes are 16px on a touchscreen, because an iPhone zooms in on anything smaller and
stays there.

**Pricing** on the home page has three plans, from `src/lib/plans.ts`. The window for getting one
(`PlanDialog.tsx`) is laid out as a checkout, but there's nothing to pay with yet: you press
**Get it** and it's yours for nothing. Anything a plan lists that isn't built says "Soon". Which
plan you have is kept in this browser with the other preferences, which anybody could change by
hand, so it has to move to the account before it costs money. Going back to Free takes nothing
off a site.

## Templates

The home page has nine templates, or Blank, which is also what **Start a new one** at the top opens, and **Home** in the toolbar goes back to it any
time. Opening another site can't lose the one that's open: if it's been changed it's saved
first, and if that's switched off, or there's no room, you're asked.

The thumbnails are not screenshots — each one is the template *actually rendered* in a
shrunken iframe, by the same `exportHtml()` used for the real download. So a thumbnail
can never go stale or lie about what you'll get.

Their photos come from Picsum by number (`photo(292)`), not at random, so a restaurant always
gets vegetables. They're there to be replaced.

Templates live in `src/lib/templates.ts`. To add one, append to `TEMPLATES`:

```ts
{
  id: "recipe",
  name: "Recipe",
  tagline: "One dish, written down properly.",
  build: () => ({
    title: "Best Pancakes",
    theme: theme({ accent: "#d97706", font: "serif" }),
    blocks: [
      b("hero", { heading: "Best Pancakes", style: "tint" }),
      b("text", { text: "Flour, eggs, milk. That's mostly it." }),
    ],
  }),
}
```

`b()` starts from a block's defaults and overrides only what you name, and `theme()`
does the same for the theme — so you only write the parts that differ.

## Editing on the page

Text is edited **where it appears**, not in a side panel. Click any heading, paragraph,
card or button in the preview and type. Select a word or phrase and a toolbar floats above
it with **bold / italic / underline / strikethrough, font, size and colour**.

The same text can also be edited **in the side panel**, for when a block is off-screen or
the text is too small to click comfortably. Both boxes are views onto the same value and
stay in step: typing in one updates the other without rebuilding anything. The panel box
has no toolbar of its own — fonts, sizes and colours are applied on the page, where you can
see them — but ⌘B / ⌘I / ⌘U work there, free from contentEditable.

The inspector still holds everything that isn't words: alignment, block size, links,
images, colours.

### Stacking order

The format bar is rendered into `<body>` through a portal. As a child of the preview panel
it was clipped by that panel's scrolling and painted underneath the side panels. The app's
layers, highest last:

```
preview                 50
format bar              95
the bar's own dropdowns 110
dialogs                 130
tooltips                140
```

The bar hides itself in full-screen preview and on the home page, where there's nothing
to format.

### How it works

The preview is a **sandboxed iframe**, so the app cannot reach its DOM, its selection or
its caret. The editing engine therefore lives *inside* the frame
(`src/lib/inlineEditor.ts`, injected only into the preview, never into an export), and the
two halves talk by `postMessage`:

```
frame -> app   sb:edit   which block, which field, the new value
frame -> app   sb:sel    caret rect, current font and size
app   -> frame sb:cmd    bold / font / size / colour
app   -> frame sb:cmd    select    move the selected-block outline
app   -> frame sb:cmd    setField  a panel edit, applied to one element
```

`setField` is why panel typing doesn't rebuild the document: the app updates the single
element that changed, and the frame ignores it if that element is focused — because then
someone is typing in it.

Blocks mark their editable text with `data-edit="heading"` or `data-edit="items.0.title"`,
added by `toHtml` only when rendering for the editor. Values come back through the same
`sanitizeRich()` allowlist as everything else, so typing in the page is exactly as safe as
typing in a panel.

Three things had to be got right, each of which silently broke editing:

- **Never rebuild the document while someone is typing in it.** Replacing `srcDoc` on
  every keystroke throws the caret to the start. Edits arriving from the frame skip
  exactly one rebuild — the frame already shows that change.
- **Selecting a block must not rebuild it either.** Moving the highlight used to re-render
  the document, which meant clicking text placed a caret and then immediately destroyed
  it, so you had to click twice. The outline is moved by a message instead.
- **`execCommand` does nothing in an unfocused frame.** The toolbar lives in the app, so
  clicking it leaves the frame unfocused; the engine calls `window.focus()` first, then
  restores the saved selection (focusing an element that lost focus brings back its
  *previous* caret).

There are **14 fonts**, all already on people's machines, so an exported site downloads
nothing.

### How it's kept safe

Rich text means storing HTML, so `src/lib/sanitize.ts` is the load-bearing part.
`sanitizeRich()` is an allowlist: `strong em u s p br span`, and on a `span` only
`color`, `background-color`, `font-size`, `font-family`, `font-weight`, `font-style` and
`text-decoration`, each matched against a pattern. Anything else is dropped — the tag
goes, its words stay. It runs on the way *in* from the editor and again on the way *out*
when rendering, so a hand-edited project file can't sneak anything through either.

It's written **without the DOM** on purpose: the same function runs in the editor, in the
export, and in Node tests, and all three have to agree exactly.

Two traps worth knowing about, both of which cost real debugging:

- **`&quot;` contains a semicolon.** Browsers serialise font stacks as
  `font-family: X, &quot;Arial Narrow Bold&quot;, sans-serif`. Splitting the style on
  `;` *before* decoding tears the font name in half and the whole declaration gets
  rejected. Decode first, then split.
- **Read the selection before calling `focus()`.** Focusing an element that lost focus
  restores its *previous* caret, throwing away the selection you were about to style.

`execCommand` still powers bold/italic/underline — it's deprecated but works everywhere,
and its `<b>` output is normalised to `<strong>` by the sanitiser. Size, font and colour
can't use it (`fontSize` only understands 1–7, `foreColor` emits `<font>` tags), so those
wrap the selection in a styled `<span>` directly.

## Spacing

Every block leaves about 28px above and below itself. A **heading is the exception**: it
keeps its space above but almost none below, because a heading belongs to what comes after
it. With equal padding it sat 76px from the paragraph it introduced — marooned halfway
between two things, so the page read as a list of unrelated items rather than sections.
It's 30px now.

The **Spacer** block adds to that rather than replacing it, so a 48px spacer between two
blocks makes a 104px gap. That surprised its author, never mind anyone else, so the field
says "Extra gap" and starts at 24 rather than 48. If a gap looks too big, that's usually a
spacer doing exactly what it was told.

Headings use `text-wrap: balance` and paragraphs `text-wrap: pretty`, which keeps a
heading from leaving one word stranded on its own line.

## Text size

Hero, Heading and Text blocks have a **Text size** control for the whole block — drag the
slider or type a number. `0` means "automatic". To size individual words instead, use the
rich text toolbar above.

Sizes render as `min(Npx, Nvw)`, so a 150px headline shrinks on a phone instead of
running off the screen. Anything above 400px is clamped.

Headings are always a real `<h2>`. There's no heading-level picker: the size slider
covers how big it *looks*, and keeping the tag fixed means screen readers and search
engines still see a proper heading.

## What you can change

Beyond the words, most of how a block *looks* is adjustable in the panel. Everything here
defaults to how the site rendered before the control existed, so opening an old project
changes nothing about it.

A hovered button doesn't lift in the editor, only on the finished site. The 1px hover
nudge moved it out from under the pointer, which ended the hover, which put it back — a
button flickered on the spot, and a button that had been dragged somewhere flickered
against its own handles.

**Buttons** — four styles (solid, outline, soft tint, or just a link), corners (follow the
theme, square, rounded, pill), three sizes, and three widths: as wide as the words, wide,
or full width. The hero's button has the same style, corner and size controls of its own.
Beyond those presets, a button can be **put anywhere and made any size by hand** — see
below.

**Heroes** — compact, normal, tall, or fills the screen. The last one centres the contents
vertically, which is why the hero wraps them in a `.hero__inner`: as direct flex children
they'd be stretched to full width, and a button would silently become a banner.

**Pictures** — a shape (as it comes, 16:9, 4:3, square, 3:4, 21:9), a width as a percentage
of the page, and which side a narrow one sits on. Anything but "as it comes" crops with
`object-fit: cover`, because a browser told only an aspect ratio squashes the picture
instead of trimming it. **Words on the picture** puts a heading and some text at its top, middle or
bottom, typed straight onto it. The picture is darkened so they can be read, but only once there are
some. On a phone it grows to hold them, so a long sentence never runs off a small picture.

**Feature grids** — one to four cards per row (two on a tablet, one on a phone, whatever
it's told), the gap between them, text alignment, and four card styles: filled, outlined,
raised, or no card at all.

**Galleries** — two to four pictures per row, all cropped to one shape so the rows line up. Each can
have a caption, under it or on it. With captions on them, a phone shows one picture to a row, because
half a phone is too narrow to read a sentence in.

**Picture and words** — one beside the other, on whichever side, and one above the other on a phone,
always the picture first. Or the picture goes behind the words. To the edge of the screen, the picture takes everything outside the column
and the words stay lined up with the rest of the page.

**Price lists** — a name, a line about it, and a price. The price is just words, so the same
block does a menu, or opening hours.

**Questions** — each opens to show its answer, with no script: it's a `<details>`. In the
editor they're always open and aren't really `<details>`, because pressing space in the
question would shut it on whoever was typing.

**Review us** — five stars for visitors to press, right there on the page. Picking one asks for an email
address, and a comment and a name if they like, and it goes where contact form messages go: *Messages*, with the average
at the top. The page shows the average and how many people it's from, unless *Average
rating* says otherwise, and nothing at all until there's a rating. It can have a button for each place people
can review you as well, like Google or Tripadvisor, or be only that: *What pressing a star does* chooses.

Everybody gets the same page whatever they pick. Asking how many stars first, and showing only the happy ones the
way to Google, is something Google forbids, and it isn't honest. To *show* what people have said, use a feature
grid, or tell Blocky "add reviews".

A published page is a file, so it asks `api/inbox/[id]` for the average each time it's opened. The answer is kept for a
minute. Turning it off works at once, even on pages already published, because the server looks at the saved site
before answering. Turning it on needs publishing again. Deleting a rating in *Messages* takes it out of the average, which is
right for junk and dishonest for a bad one; the app says so when asked to delete one.

Comments go on the page too, but only the ones the owner picks: open one in *Messages* and press *Show on the page*.
Anything a stranger types could otherwise be on somebody's business page a second later. The line under *Send* says it might be
shown, and a comment can only be picked if its writer saw that line, so ones from before, or from a page that
keeps them private, never can be. Picking only the nice ones is possible. The average beside them counts everybody. A
page gets the newest thirty.

Whether a comment may be shown is kept in the phone number's column, which a rating has no other use for.

A rating is kept as a message that starts with its stars. Its sender has a second half, which a contact form's never
does, so typing stars into a form doesn't make one. Nobody signs in to rate, and the email isn't checked: it's
there to write back to, and for telling people apart.

The stars work before the owner has signed in, too. The inbox is made the first time it's needed, belongs to nobody,
and has a key that stays in this browser, never in the site, because sites go into files other people get.
Signing in hands it over with everything in it. A contact form doesn't get this: an average is some use to
everybody, and a message nobody can read is only lost.

One person gets one rating every 30 days, and so does one email address; a second try is told so and isn't counted. A published page is
sandboxed and has nowhere to remember anybody, so they're told apart the way visitors are: a hash of their address
and browser, made differently for each site. It's a good guess, not proof. Somebody determined can use another browser,
and two people with the same phone on the same wifi look like one. By address alone, a whole café would have been one.

A block from before the stars did anything carries on linking to its first place. If no place ever got an address, its
stars did nothing at all, above the heading, looking just like ones that work. Those become real ones when the site is opened.

The stars work in the app too. Press one in the editor, or *Send* in Preview, and a window asks before sending it,
because most clicks in the editor are somebody picking a block. It's a real rating and follows the same rules:
it counts in the average, and it's the one you get for 30 days. The contact form in Preview still only pretends.

**Videos** — a picture that links to the video, not a player. Published pages are sandboxed,
and the players refuse to run in one. YouTube addresses bring their own picture.

**Footers** — always at the bottom, or wherever you put it if you'd rather. At the bottom means
the bottom of the screen on a page too short to fill it, and the end of the page on a longer
one. Nothing goes underneath: `keepFootersLast()` runs on every change, so a block that's
added, dropped, pasted or written by Claude lands above it. Footers made before there was a
choice stay where they were until you pick.

**Spacers** — still a gap, and now optionally a line across it: full width, a short rule in
the middle, or dotted.

**Behind any block** — see below.

**The whole site** — a separate font for headings, the air around every block, and line
spacing, alongside the colours, body font, content width and corner roundness that were
already there.

Values are read through a `choice()` helper that falls back when a prop is missing or
unrecognised, so a block saved before any of this existed renders exactly as it did, and a
hand-edited project file can't produce a class that isn't in the stylesheet.

### What's behind a block

Every site had the same outline: one colour, one column. We built the same site twice, once here and
once by hand, and that was most of the difference. So any block can have a colour or a picture behind
it, right across the screen, and the block under it can carry on with the same one. It's all in
`src/lib/bands.ts`.

- **The colours of the words follow.** `bandOf()` measures contrast and picks from the theme, then
  white or near-black, so nobody ends up with grey on red. A button that would be the colour of what's
  behind it is turned over. Swapped colours are written out rather than `--text: var(--bg)`, because
  each would then be waiting for the other, and CSS gives up on both.
- **"Same as the block above" is a choice**, not something worked out. Two blocks with the same
  picture might be meant as two pictures. With nothing above it to share, it's just the page.
- **The picture is an `<img>`**, not a CSS background: an address in a stylesheet is one more thing to
  break out of.
- **`100vw` includes the scrollbar**, so anything that wide sticks out sideways by half of one. The
  body clips it. `<main>` can't, or it would be cut to the column it's there to escape.
- **None of the CSS is sent unless a site uses it.** A site without any comes out byte for byte as before.

### Fonts from the web

The first fonts are whatever the visitor's device has, so Futura is only Futura on a Mac. The ones after
Brush Script are fetched, and look the same everywhere. They come from Bunny Fonts, which says it keeps
no logs; Google's would hear about every visitor. Only the fonts a site uses are asked for. If they
can't be reached, the nearest one on the device is used.

The preview waits for them, up to 0.7 seconds, before it swaps in a new frame. Without that every change
flashed in another font.

### Claude edits don't undo any of it

Claude used to return the whole page as words, so a block came back with none of the looks
somebody had chosen: ask for a shorter headline and your pill buttons went back to being
rectangles. Now it only says what's different, and `applyChanges()` touches nothing else. Blocks
keep their ids through an edit too, so whatever was selected stays selected.

### Moving and sizing a button on the page

Select a button and it gets a box with four handles: **move** (the circle on its left),
**corners** (the filled circle at the top right), **width** (the right edge) and **width
and height together** (the bottom right corner). Drag them. Arrow keys nudge the selected
button a pixel at a time, or ten with Shift held.

The five numbers behind those handles — `x`, `y`, `w`, `h`, `r` — are ordinary block props,
all meaning "leave it alone" at 0, and they appear in the panel as sliders too, so you can
drag roughly and then type the exact number. The hero's button has the same five under
`buttonX`, `buttonW` and so on; `boxKey()` in `blocks.ts` is what maps between them.

It works the way everything else in the preview does. The handles live *inside* the frame
(`src/lib/boxHandles.ts`), because the frame is sandboxed and the app cannot measure
anything in it. While the pointer is down that script moves the pixels itself, so the drag
never waits for a round trip, and it posts `sb:box` messages the app folds into the real
props. It brackets the whole drag with `sb:dragging`, which is the existing signal that
stops the app replacing the document — otherwise the first mousemove would delete the very
handle being held.

Two details that took a try to get right:

- **The nudge rides on `--bx` / `--by`, not `transform` directly.** `.btn:hover` lifts a
  button by a pixel, and a transform written inline lost to that rule the instant the
  pointer arrived — so a button you had just dragged jumped back under the cursor.
- **Snapping is what makes it usable.** A free drag can't hit "centred", and can never
  quite get back to zero. The move handle lines up with the column's left edge, centre and
  right edge, and with the button's own starting point, whenever it comes within 7px.

### Sizing a picture on the page

A selected picture has three handles (`src/lib/pictureHandles.ts`): the bottom corners make it bigger
or smaller, and the bottom edge makes it taller or shorter, trimming the picture rather than squashing
it. A button's size is in pixels, but a picture has to fit a phone as well, so its width is a share of
the page and its height a share of its width. The width catches on a quarter, a third, a half and so on.
A height of its own is one more *Shape*, so choosing another shape in the panel takes it off again.

A picture can have a frame, 1 to 40px thick, in the theme's colour, black, white or any other. It's
drawn inside the picture's size, so a thick one doesn't push it off a phone. Its colour and thickness
only show in the panel once there is one: a field's `when` says which choice it waits for.

### The corners bug this turned up

Picking Square or Pill did nothing *in the editor* — and worked perfectly in the exported
file, which is a maddening way to find a bug. The preview's own stylesheet ends with

```css
[data-edit] { cursor: text; border-radius: 3px; }
```

which rounds the boxes you can type into. A button's text is edited in place, so the
button *is* a `[data-edit]` — and `[data-edit]` and `.btn--pill` have exactly the same
specificity, with that rule coming last. Every button in the preview was 3px, whatever it
had been told. It's `[data-edit]:not(.btn)` now.

### Links inside a paragraph

Select a few words, press **🔗**, and they become a link — to a URL, an email address, or
one of your own pages from the dropdown. Tick **Make it look like a button** and the same
words come out as a small solid button sitting in the line of text. Putting the caret in an
existing link fills the panel in, so you can retarget it, restyle it, or **Remove** it.

This meant teaching `sanitizeRich()` about `<a>`, which is the one part of this app where a
mistake is a security hole rather than a wonky margin. It takes `href` and nothing else,
through a `safeHref()` that strips control characters *before* testing the scheme — so
`java\nscript:alert(1)`, which browsers are perfectly happy to follow, is not a link. It
reads entities before that, because `javascript&#58;alert(1)` has no scheme until a browser
turns `&#58;` into a colon. That one used to get through. Now every `&` is escaped on the
way out, so the browser reads exactly the address that was checked. Only
`http`, `https`, `mailto` and `tel` are allowed, alongside fragments and relative paths.
The only class permitted is `link-btn`, from an allowlist of exactly one. Every `onclick`,
every `data:` URL, and every attempt to close the attribute early ends up as plain words.

`safeHref()` deliberately repeats a little of `normalizeUrl()` from `blocks.ts`. The
sanitiser is the last line of defence and must not depend on a caller having tidied up
first — and `blocks.ts` imports *this* file, so the dependency can only point one way.

The address box couldn't be clicked into for a while. The bar cancels every mouse press so
that pressing **B** doesn't take the caret out of the page, and that cancelled the press on
the box too — so what you typed replaced the words you'd selected. Anything you type in
is now let through. If you add another box to the bar, it has to be an `<input>` to count.

### Undo

⌘Z and ⌘Y (or ⇧⌘Z, or Ctrl, or the arrows in the toolbar) step through the last hundred changes,
wherever the caret is. `src/lib/history.ts` keeps the old `Site` objects; they share
everything that didn't change, so keeping them is cheap.

- **Changes to the same thing in quick succession are one step**, so a dragged slider isn't
  forty. A long run of typing is still broken up every few seconds. Adding, deleting and
  moving always get a step each.
- **Being published isn't undone.** That wouldn't take the page down, only forget its address.
- **Opening another site starts afresh**, so undo can't bring the last one back over it.
- The frame has to listen for the keys as well, since the app never hears a key pressed in it.
- Boxes that aren't part of the site — the chat, the link address — are marked
  `data-native-undo` and keep the browser's own.

### Other keys

⌘S saves (or Ctrl). ⌘C, ⌘X and ⌘V copy, cut and paste the selected block, even into another
site; ⌘D duplicates it, Delete removes it and Esc lets go of it. ⌘K turns the selected words
into a link. While there's a caret in some text, the block ones leave the keys to the text.
As with undo, the frame listens too, and passes them on as `sb:key`. **Settings** lists them.

### Settings

Two kinds, kept apart. **This site** is part of the site and goes wherever it goes: the name,
description and language, the menu, and
whether links to other sites open a new tab. **App** is how you like the builder, kept in
this browser by `src/lib/prefs.ts` and never put in a site.

- **Dark mode turns the palette over** in `globals.css`, instead of adding a `dark:` to every
  class: white means "the panel" and slate-900 means "the words", so changing what they are
  changes everything. A script in the page's head picks before anything is painted, because
  by the time React runs a white screen has already flashed. The page being built is in a
  frame, and isn't touched.
- **A backup** is every saved site in one file. Putting it back never replaces anything. It
  doesn't hold the keys to live pages, so in a new browser they stay up but can't be changed.
- **Auto-save** is on unless you switch it off. It waits for a change, so looking at a
  template doesn't fill your list, and a site you've just deleted from there isn't put back
  because it's still on screen. Off, a saved site and its Live page wait for Save, and
  anything that would lose changes asks first. Where a site is published is kept either way.

### Your own pictures

Choose one in the panel, or drop it on the page: onto an image to replace it, anywhere else
to add one. Or copy one anywhere and press ⌘V. It goes after the selected block, or in place of an
image that still has its stand-in. The browser shrinks it first (`src/lib/uploadImage.ts`), which also removes the
location a phone writes into its photos. GIFs go up as they are, or they'd stop moving.

```
POST /api/image   → stores the picture, returns { url }
GET  /image/<id>  → serves it
```

"Copy image" puts the picture itself on the clipboard. Copying a piece of a page, or an image's
address, only says where it is, and a browser won't read another site's picture. So `POST
/api/image/web` fetches it and keeps a copy: showing it from where it was would work until they moved
it. A server that fetches any address it's given can be pointed at things that aren't public, so
`fetchPublic()` (`src/lib/publicFetch.ts`) has the connection itself check where a name leads, at
every redirect.

⌘V already pasted a copied block. Whichever was copied last is what's pasted: copying a block puts its
words on the clipboard, which takes the picture off it.

They're in the same private Blob store, under `images/<day>/`, rather than inside the
project: `localStorage` holds about 5MB, which is one or two photos. What a file is gets
decided by its first bytes, never its name, because an SVG or HTML file served from here
could run scripts. The public site takes 60 pictures a day from one visitor and 600 in all.

The address points at wherever the builder was running. A picture added on
`localhost` **won't show for anyone else**, so add pictures on the deployed one.
`vercel blob del images/…` removes one; copies can stay cached for a week.

### A picture from the web

“Find a picture of a sunny kitchen” makes Blocky search and show six at a time in the chat. Clicking one
puts it in the picture you'd selected, or in a new one, and clicking another swaps it. He doesn't
choose by himself: the first result for “wedding flowers” was an empty marquee.

`src/lib/findPictures.ts` asks Wikimedia Commons, then Openverse if that has nothing or is busy. Both
only for pictures that have been given away (CC0, or out of copyright), so nobody owes a credit. That
isn't permission from whoever is *in* the picture. Commons is asked to leave out nudity, which goes by
captions, so it's most of the way and not all of it.

The browser does the asking. From a server, Commons said it was too busy every time, and Openverse
allows ten searches a day from one address. So the words of the search go to them, and nothing else.
The chosen picture is kept with your own, and counts towards the day's.

### Your logo

At the top of the **Theme** tab. It takes the place of the site's name in the bar at the top,
or sits next to it if you tick the box, and clicking it goes to the first page. A site with
one page has no menu, so no bar either, until it has a logo: then it gets one with nothing
else in it. It's also the picture in the browser tab, unless Settings has an emoji. Untick *Show it
at the top of the pages* and the tab is the only place it's used. The name goes back in the menu then, unless you
untick that as well, which leaves only the links.

Logos often come as SVG files, which can't be stored for the reason above. The browser draws
one as an ordinary picture first, 1000 pixels along its longest side.

It's part of Plus, so on Free the Theme tab offers that instead. A site that already has a logo
keeps it, and can still change it, whatever plan you're on.

### Dark mode for a site

In the **Theme** tab: off, on a button visitors can press, following their device, or always. It
swaps the background, text and muted colours for dark ones and lightens the accent where it's
used for words. The colours picked for the site aren't touched, so turning it off brings them back.

- **The button** is a moon in the top bar, or in the corner if there's no bar. It starts as the
  visitor's device is. It remembers what they chose on your own host, but not on a Sitebuilder
  link: pages there are sandboxed, and a sandboxed page isn't allowed to store anything.
- **In the editor** *Always* shows as it is. The other two show the light page, because that's the
  one whose colours are being picked; Preview has the real thing.
- **A site that's dark already** has nothing to switch to, so it does nothing there.

### Preview no longer jumps to the top

Any change the frame didn't make itself replaces the whole preview document, and a fresh
document starts at the top — so nudging a colour on a long page threw you back to the
beginning of it. The frame reports its scroll position as it changes, the app keeps the
last one, and `previewHtml()` takes it as an argument and scrolls there as the document
loads. Switching pages still starts at the top, because that's a different page.

The app can't simply read `contentWindow.scrollY`: the preview is sandboxed without
`allow-same-origin`, which is the whole reason the editing engine lives inside it.

## Preview

**Preview** in the toolbar opens the finished site full-screen — the actual exported
file, running for real. Buttons jump between pages, the nav works, links behave. It opens
on whichever page you were editing. Desktop / tablet / mobile widths; `Esc` to leave.

While *editing*, a single click on a button selects it (so you can change it) and a
**double-click** follows it to its page. There's also an "Open page →" shortcut next to
any "Goes to" dropdown.

## Dialogs and the colour picker

**Nothing in the app uses browser-native UI.** Four kinds were replaced:

| Native thing | Replacement |
|---|---|
| `window.alert` / `window.confirm` | `Dialogs.tsx` — `useDialog()` |
| `title=""` tooltips | `Tooltip.tsx` — `<Tip label="…">` |
| `<select>` dropdowns | `Select.tsx` |
| `<input type="color">` | `ColorPicker.tsx` |

The only native UI left is the **file picker** (`<input type="file">` for "Open a file…"),
which is an operating-system window that no web page is allowed to replace. `<iframe
title="…">` also stays — that's an accessibility name, not a tooltip, and never appears
on screen.

`Tip` clones its child and adds the hover handlers to it, so no extra element enters the
layout. One bubble is rendered for the whole app and positioned `fixed` from the target's
rect — an absolutely-positioned one would be clipped by the scrolling sidebars.

`Select` renders its list in a portal for the same reason, and closes on scroll or resize
because its position was measured when it opened. Arrow keys, Home/End, Enter and Escape
all work.

Dialogs go through `DialogProvider` in `src/components/Dialogs.tsx`:

```tsx
const dialog = useDialog();

const ok = await dialog.confirm({
  title: `Delete "${page.name}"?`,
  message: "It has 3 blocks on it, which will go too.",
  confirmLabel: "Delete page",
  danger: true,        // red button, for anything that throws work away
});
```

`dialog.alert({ … })` is the same without a cancel button. Both return promises, so call
sites read like the native ones they replaced.

Two things in there are easy to get wrong:

- **`onConfirm`** runs *synchronously inside the confirm click*, before the promise
  resolves. `window.open()` needs that — after an `await`, the browser no longer counts
  the call as something you asked for and blocks it as a popup.
- **Whether a dialog is open lives in its own context**, separate from the
  `confirm`/`alert` functions. Putting it in the same object would change that object's
  identity whenever a dialog opened, so any effect depending on it would re-run and open
  another one — an infinite loop.

**The colour picker** (`ColorPicker.tsx`) is one line per channel — R, G, B — each with a
slider and a typeable number, plus a hex box and some presets. Each track is a gradient
of what *that* channel does to the current colour, so you can see where you're going
before you drag. Click the swatch to fold the sliders away.

## What can still hand control to the browser

The app was swept for anything that triggers browser-native UI. What's left, and why:

| Still native | Why it stays |
|---|---|
| File picker (`Open a file…`) | An OS window. No web page may replace it. |
| Download (Export HTML, ⤓) | The browser's own save flow. |
| New tab from "Yes, open it" | That *is* the feature — and it's asked for first. |
| Drag ghost when reordering | Part of HTML5 drag and drop. |
| Spellcheck squiggles in text boxes | Wanted — it's your site's writing. |
| `<iframe title>` | An accessibility name, never drawn. |

Three things were found and closed:

- **Autofill dropdowns.** Browsers pop a saved-value list over unmarked fields. Every
  input and textarea now carries `autoComplete="off"`; the link box also turns off
  autocorrect and autocapitalise, which mangle URLs.
- **`allow-popups` on the preview frame.** Not needed — link clicks are intercepted and
  the *app* opens the tab after asking. Removed, so a previewed page can't open one
  behind your back.
- **`allow-modals` is never granted.** A previewed page calling `alert()` is ignored by
  the browser, so a site you build can't interrupt you while you edit it.

There are also **no `<form>` elements**, so the browser's own "Please fill in this field"
validation bubbles can never appear.

### A link is looked at before it's used

Type an address for a button or for words, and it's checked before the link changes
(`src/lib/checkLink.ts`, through the same `/api/check` as a published page). If there's no page
there you're told, and the old link stays. *Use it anyway* is there because the page may not be up
yet, and because a check can be wrong. Only web addresses are checked, not emails, phone numbers or your
own pages.

- **A video is asked about somewhere else.** YouTube answers 200 for a video that doesn't exist and
  says so on the page, so its oEmbed address is asked instead, and Vimeo's.
- **Links Blocky brings are checked as well** (`checkNewLinks()`), since a model can make one up that
  looks right. One that goes nowhere is left as it was, or left out with its words kept, and Blocky
  says so. Links that were on the page already aren't looked at again.

So a button's address isn't applied as you type any more, but when you leave the box or press Enter.
By then you may be on another block, so the answer goes to the block it was typed for, and a problem
comes as a dialog.

## Links that leave your site

In the preview, clicking a button that points anywhere other than one of your pages
doesn't follow it. You get a dialog instead:

> **This button points outside your site** — It goes to another website (github.com).
> Do you want to open it in a new tab?

"Yes" opens it in a new tab, so the preview stays where it is. Empty links (`#`) say so
rather than doing nothing silently. In the editing pane it's a **double-click** that
asks, since a single click selects the block.

**The exported site never does this** — visitors expect links to just work, and a site
that interrogates you before every link would read as broken. The guard is injected only
into the preview documents (`EXTERNAL_LINK_GUARD` in `render.ts`). Say the word if you
want it in the real export too.

## Putting a site online

**A site has one link.** *Publish* in the toolbar makes it, and from then on the button says
*Published* and shows it. There are two kinds, and a site has one or the other:

- **A Sitebuilder link** — one button, no sign-up. The page goes on Sitebuilder itself at a short
  address like `/site/my-portfolio-348511`, and **keeps up with your edits**: change something
  and the page changes too, so a link you already sent stays right.
- **Your own link** — on your own Vercel or GitHub account, with a token, or any address you paste
  in. GitHub also keeps the code.

Choosing the other kind replaces the link, and the box says so before you do. The Sitebuilder page
is taken down by itself. A page on your own account can only be deleted there, so it says that
instead. **The new link is looked at before the old one goes** (`lookAt()`). An address you paste has
to have a page at it, or nothing changes and you're told why. A new page on Vercel or GitHub gets half
a minute to come up; if it hasn't, the old one is left for you to take down. A site that refuses
to be checked (a 403, say) counts as there. `src/lib/published.ts` holds the rule. Sites from before it can have several links on
record: the newest of their own is shown, and an older Sitebuilder one is offered up to take down.

There used to be a third kind, with the whole site packed into the link itself. It was a frozen
copy that looked like a second address. None are made now, but the ones already sent still open.

### How Live works

```
POST /api/site   → stores the page, returns { id, editKey, url }
                   (with an id and its key: puts that one back up)
PUT  /api/site   → replaces it, if you have the key
GET  /site/<id>  → serves it
```

Pages live in a private Vercel Blob store. Private, not public, on purpose: the serving
route reads with `useCache: false`, so an edit is visible **immediately** — a public blob
can serve up to a minute stale, which would make a page look broken right after you changed
it.

The **edit key is never stored anywhere.** It's an HMAC of the id with a server-side secret
(`SITE_EDIT_SECRET`), so the server can recognise a real one without keeping a list, and
there's no key sitting in the store to be read. The browser keeps its copy in
`localStorage`, deliberately *not* in the project — otherwise anyone you sent the `.html`
to could overwrite your live page.

Updates wait for a **pause in the typing** (2.5s) rather than firing per keystroke, so a
sentence is one upload rather than forty. The corner shows "updating…" then "up to date".

### It checks that the page is really there

A recorded address isn't proof of anything — a page can be taken down, or a host can still
be building it. So the corner asks before it claims: a green dot and **"Online at"** when
the address answers, a red dot and **"Not answering"** when it doesn't, grey while it finds
out. Checked when the address changes and again after each edit is uploaded.

The browser can't ask another site directly (it won't answer a cross-origin request), so
`/api/check` asks on its behalf and reports only the status code. Fetching a URL somebody
else chose is a way to make a server knock on doors it shouldn't, so before anything is
requested: http(s) only, the hostname is resolved and refused if it lands on a private,
loopback or link-local address — including the cloud metadata address — and redirects
aren't followed. This app's own host is allowed through by name, or pages hosted here would
look dead during local development.

### A published page can't see the builder

Pages at `/site/<id>` share an address with the builder, and anyone can publish any HTML. So
they're served with a `Content-Security-Policy: sandbox` header that leaves out
`allow-same-origin`. Without it, a script on somebody's page could read the `localStorage` of
whoever opened it: their saved sites, their edit keys, and any token they'd asked the
browser to remember.

### If someone puts something bad up there

Anyone who can reach the app can publish a page on your domain — that's the cost of "no
account". Pages are capped at 2MB. To see what's there and remove something:

```bash
vercel blob list --prefix sites/     # everything published
vercel blob del sites/<id>.html      # take one down
```

If it's ever a real problem, Vercel's Firewall can rate-limit `/api/site` without touching
the rest of the app.

### Counting visitors

*Visitors*, behind the dots, shows how many people opened the page each day. The page is served
from here, so `/site/<id>` counts them as it goes past (`src/lib/visitStore.ts`): there's no script
in the page, no cookie, and pages published before this existed are counted too.

- **A person counts once a day.** They're told apart by a hash of their address and browser that
  is different for every site and every day, and yesterday's hashes are deleted. What's kept is
  two numbers a day.
- **Not everything that asks for a page is a person.** Search engines, chat apps drawing a link's
  card and the check above are left out. So are you, when you open it from the builder. Type the
  address in yourself and you do count.
- **The edit key is what shows them**, so it works without an account.
- **Only on a Sitebuilder link.** A page on your own Vercel or GitHub never comes past here, and
  counting it would mean putting a script in it that reports home.
- Days start at midnight in UTC, not where you are.
- **Where they came from is kept as totals**: how many from each site, on which sort of device, from
  which country (Vercel says). Nothing ties one to another or to a person. Only the name of the
  site that linked is kept, never the whole address. Most apps don't say, so they count as "The
  link itself", and an iPad says it's a Mac.

It's part of Plus, but everyone's are counted, so the numbers are there when you get it. After
pulling this, run `npm run db:setup` once for the new tables.

### A password on a site

*Password*, in the Published box, for a site that isn't for everyone. It's part of Plus, and only
works on a Sitebuilder link, since we have to be the one serving the page (`src/lib/siteLock.ts`).

- **The lock is the first line of the stored page**, as a salted hash. In the database it would
  have meant that every site goes down when the database does, and two things to keep in step. The
  first line is taken off before the page is sent.
- **Every update reads the lock and writes it back.** So the browser sends its changes one at a time:
  an update already on its way when a password was set would have landed after it, and taken it off.
- The right password gets a cookie that works for that one page for 30 days. It's made from the
  hash, so changing the password shuts out everyone who knew the old one.
- Ten guesses an hour each. The page that asks says nothing about the site, not even its name.
- Taking the page down deletes the lock with it. Publish says so before you put it back.
- It covers the page, not the pictures in it: those have addresses of their own, and anyone given
  one can open it. A downloaded copy has no password either.

### What a shared link looks like

**Settings** has a description, a picture and an emoji for the browser tab. They
become the tags search engines and chat apps read. Left blank, the description is the
first words on the page and the picture is its first picture, since most people will never
fill them in.

It also has the language, which is what screen readers and translators go by, and a box that
asks search engines to leave the site out. That's a request, not a lock: anyone with the link
can still open it.

### Taking it down

*Take down* is in the Published box. The page is deleted, and stays deleted: another browser with
the site still open can't bring it back with its next edit, because an update to a page that isn't
there is refused. Pressing Publish again is different, and puts it back **at the same link**. The
site remembers it was there (`down` on the record) and the browser keeps the key.

A copy of a site starts out unpublished. Both copies used to think the live page was theirs,
and whichever was edited last won. Opening a downloaded file of a site you still have is a copy
too (`notAnother()`).

### Publishing over something else

GitHub and Vercel publish into whatever has the name you typed. If there's already a
repository or project called that, and this site didn't put it there, you're asked first.

### The address is remembered

Publishing used to show the link once, and closing the dialog lost it. Now the site keeps it
(`site.published`), and the **bottom corner of the right-hand panel** always says where it stands:
"Not published", or a green dot with the address and a Copy button. The panel scrolls under it;
the corner stays put.

It travels inside the project, so it survives a reload, and comes back when you reopen the
downloaded `.html`. Visitors never see it: it lives in the embedded project block, not the
page. The share link isn't listed there, because pressing the button again rebuilds exactly
the same link from the site itself.

### Why there's no permanent free host without an account

Because permanent anonymous hosting gets used for scam and malware pages within days. The
drop services square that circle by handing out a URL to anyone and deleting it an hour
later. Anything that stays up wants to know who put it there — which is the whole job the
token does.

Of the two that stay up, **GitHub Pages is the better first one**: the account is free with
no card, the site is permanent, and your code lives next to it.

Each of those needs a **token**, which is how the host knows it's you. The dialog links straight to
the page that makes one (Vercel: any name, Full Account; GitHub: a classic token with the
`repo` box ticked).

### About the token

A token is like a password — anyone who has it can act as you on that site. So:

- It is sent to the host, used once, and **never stored or logged** by this app.
- "Remember this token in this browser" is **off by default**. Turning it on saves it in
  `localStorage` on that computer only. Don't tick it on a shared or school computer.
  **Settings** lists the remembered ones, with a button to forget each.
- If one ever leaks, delete it on the host's tokens page; it stops working immediately.

### How it works

The browser can't call these APIs directly — they don't allow it (CORS) — so the request
goes through this app's own routes, which forward it and translate the reply into plain
English:

```
src/app/api/publish/vercel/route.ts   POST /v13/deployments, one inlined index.html
src/app/api/publish/github/route.ts   create repo -> PUT contents/index.html -> enable Pages
```

That means **the builder has to be running** (`npm run dev`) to publish. Download still
works offline.

The GitHub route treats "repository already exists" (422) and "Pages already on" (409) as
success rather than errors — that's what republishing looks like.

## Saving

Two kinds, deliberately:

- **Inside the app**, in the browser, a site is saved as soon as you change it, and keeps
  being saved after that, unless you switch **Auto-save** off in Settings. Your sites show up on the home page with live thumbnails — open,
  copy, or delete them there. The word beside the title says whether it's been saved.
- **Download** saves one `.html` file that is both things at once: a finished web page
  anyone can open, *and* the project. **Open a file…** takes it straight back, so there's
  no second file to keep track of.

In-app saving uses the browser's `localStorage` (a few MB, this browser only). If it
fills up, it says "No space" rather than pretending it worked — that's when
to download a project file.

- Work in progress autosaves to `localStorage`, so a refresh never loses anything.
- **One file does both jobs.** `exportHtml(site, { embedProject: true })` tucks the project
  into the page as an inert `<script type="application/json">` block, and
  `projectFromHtml()` reads it back. Visitors never see it; it costs about 2KB. Every `<`
  in that JSON is escaped, so a site whose own text contains `</script>` can't close the
  tag early and break out into the page.
- It's left out of the **share link** on purpose — there every byte becomes URL characters.
  Downloads and published sites carry it, so a live page can be pulled back in and edited.
- Old `site-project.json` files still open.
- Old project files from before pages existed still open — `migrate()` in `src/lib/site.ts`
  turns their single block list into one "Home" page.

### Older versions, and deleted sites

Undo is gone when you close the tab. *Older versions*, behind the dots, isn't: `src/lib/kept.ts`
keeps what a saved site looked like for 30 days. It's part of Plus, but everyone's are kept, so
they're there when you get it.

- One is kept when a site is opened, every ten minutes while you work, when you press Save, and
  just before you go back to another. After a day, only the last one of each day stays.
- **Going back is a change like any other.** It can be undone, it's sent to the published page, and the
  link and the inbox stay as they are.
- A deleted site goes to *Deleted*, beside "Your sites", for the same 30 days. It comes back with
  the id it had, because that's what its versions are kept under.
- They're in IndexedDB, not `localStorage`, which has no room for a month of them. So they're **in this
  browser only**: signing in doesn't bring them to another computer, and clearing the browser
  loses them. Signing out removes the account's.

## Accounts

Optional. Without one, everything works as it did and stays in the browser. **Sign in** with
Google and your saved sites are kept in your account as well, so they're there on any
computer you sign in on — and so is the right to change your live pages, which used to be
lost for good along with the browser that made them.

### How the copies are kept the same

The browser's copy is still the one you work on, so nothing waits for a connection.
`src/lib/cloudSync.ts` runs when you open the app, come back to the tab, or pause typing.
Every save in the account has a version number, and a save only goes in over the version it
was made from. So it can tell "newer there" from "newer here" without trusting a clock.

**Changed in both places, both are kept.** The one from this browser steps aside as
"… (from this browser)". Nobody can guess which of the two you'd rather lose.

**Signing out takes your sites off the browser**, in case it's shared, but only after
checking they're in the account. Sites that belong to someone else who signed in there are
never touched or uploaded.

**Delete my account** removes the account, the sites and messages in it, and takes down its
live pages. Sites in the browser stay there. Uploaded pictures stay up too: they aren't tied
to an account, so there's no telling whose they were.

### Working on a site together

*Work together*, behind the dots, makes a link. Whoever opens it and signs in can change the site
too, up to five people with its owner. It's part of Studio, which is free for now. The site stays in
the owner's account, and `project_members` says who else may open it.

There's no live connection. While a shared site is on screen the browser asks every six seconds
whether there's a newer one, which is slower than watching somebody type and has nothing to keep
running. Two people changing it in between is ordinary here, so the rule above, both kept as two
sites, would fill everyone's list with copies. A shared site also keeps `base`, the site as it was
when this browser and the account last agreed, and `mergeWhole()` uses it to put both changes in.
Only when both changed the very same words does one win: the later one to arrive.

Undo starts afresh when somebody's changes come in. Going back to before them would have taken them
out again, for everyone.

Somebody who's let in is never given the page's key. A key can't be taken back, so they'd be able to
change the page after being taken off the site. `PUT /api/site` looks at who's signed in instead.
That makes `published` on a shared site worth protecting: whoever sets it chooses which page they may
change. So the server keeps the owner's `published` and `inbox` whatever a member sends.

### Handing a site over

*Hand it over* makes a link that works once. Saying yes moves the site to the other person's account
with its page and its messages, in one transaction, and everyone else is taken off it.

The awkward part was the key. It's worked out from the page's id, so the old owner's browsers would
have been able to change the page for ever. `live_keys` counts how many times a page has changed
hands, and the count goes into the key. Pages that never have aren't in the table, and their keys are
what they always were. If the database can't be asked, the answer is no.

The old owner's browsers find out from `handed_over` and put a copy with the deleted sites, without
the page or the inbox. A page on their own Vercel or GitHub doesn't move.

Only a hash of each link is stored. The link itself has the secret after a `#`, so it never reaches a
server's logs, and it's kept in the browser until it's answered, because signing in goes by way of
Google and comes back without it.

### The contact form

A **Contact form** block sends to an inbox in your account, which you read under
**Messages**. Being signed in with one on the page is all it takes to connect it; until then
the panel and the Publish window both say it can't send. Nothing arrives by email yet,
because sending email needs a domain.

```
POST /api/inbox        → makes an inbox, returns { id }
POST /api/inbox/<id>   → a visitor's message, from any website
GET  /api/messages     → what's been sent, for whoever is signed in
```

- **Every site has its own inbox.** *Messages* in the editor shows that site's and nothing else;
  on the home page you pick the site first. A copy gets a new inbox. Copies used to keep the
  original's, so one that still does is given its own when it's opened (`borrowsInbox()`).
- **It works wherever the page is**: downloaded, on GitHub, anywhere. The inbox id is in the
  page for all to see, but it only lets you put a message in, never read one.
- **It isn't a real form submission.** Published pages are sandboxed, and a sandboxed page may
  not submit forms. A script sends it instead, as `text/plain`, which a browser will post to
  another site without asking first.
- **Spam** is held back by a box people can't see, five messages an hour from one visitor, and
  two hundred a day for one inbox.
- **Every word can be changed**, the thank-you included, because not every site is in English.
- The page sends to wherever the builder was running, so a form published from `localhost`
  reaches nobody. Publish from the deployed one.

### Setting it up

1. A Postgres database in `DATABASE_URL`: `vercel integration add neon`, then
   `npm run db:setup`.
2. `BETTER_AUTH_SECRET`: any long random string.
3. `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, from a Web application client in Google
   Cloud, with `<address>/api/auth/callback/google` as a redirect address for each place
   the app runs.

Miss any of them and the Sign in button doesn't appear. An address of your own goes in
`SITE_HOST`; anything not listed in `src/lib/auth.ts` is refused, which includes preview
deployments. Google is asked for a name, an email address and nothing else, and the tokens
it sends back aren't kept.

The functions run in Frankfurt (`vercel.json`) because that's where the database is.
Local development uses **the same database** as the live site.

## Pages

A site is a list of **pages**, each with its own blocks. Add, rename (double-click),
reorder (drag), copy and delete them in the top-left panel.

Export is still **one single `.html` file**. Every page becomes a
`<section class="page" id="slug">`, and a small script shows whichever one matches the
URL hash:

```
yoursite.html          -> first page
yoursite.html#about    -> the About page
```

The browser back button works, and a nav bar is generated automatically once you have
two or more pages (switch it off with the checkbox). A logo stays when the menu is off.

Any "Goes to" field on a button, hero, or footer link is a **dropdown of your pages** —
picking one stores `#slug`. Rename a page and every link pointing at it is rewritten to
follow, so links don't silently break.

One consequence worth knowing: because it's a single file, a visitor downloads the whole
site at once. That's ideal for a handful of pages and wrong for a hundred.

## How it's put together

The important idea: **there is one source of truth for HTML.** Every block knows how to
turn itself into an HTML string, and that same string is used for *both* the live preview
and the export. So the preview can never drift out of sync with the real output.

```
src/lib/types.ts       Block, Site and Field types
src/lib/blocks.ts      every block: its fields, its defaults, its toHtml()
src/lib/render.ts      the site stylesheet + full-document builder
src/components/Editor.tsx     the 3-column app (palette | preview | inspector)
src/components/Inspector.tsx  builds the edit form from a block's `fields`
src/components/HomePage.tsx    the front page: your sites, templates, live thumbnails
src/lib/templates.ts          the starting-point sites
src/lib/site.ts               pages, slugs, and the save-file migration
src/lib/projects.ts           the in-app saved-sites store
src/components/PreviewOverlay.tsx  full-screen preview of the real export
```

### Two iframe traps, already hit

**Base URLs.** A `srcdoc` iframe inherits its base URL from the parent page, so inside
one, `href="#about"` resolves against the *editor's* URL — the iframe loads the editor
into itself. The full-screen preview therefore serves the site from a **blob URL**
(`PreviewOverlay.tsx`), which gives the document a URL of its own.

**Blocked navigation.** A sandboxed frame isn't allowed to navigate to a blob URL, so
`location.hash = "about"` is silently refused and nothing happens. The routing script in
`render.ts` therefore handles page-link clicks itself, and only touches `location.hash`
when the protocol isn't `blob:`. On a real host the hash still updates, so the back
button works.

The preview is an `<iframe>` so the site's CSS can't collide with the editor's CSS.
A tiny injected script posts a message up when you click a block, which is how
click-to-select works.

## Adding a new block type

Nearly all of it is in `src/lib/blocks.ts` — the editor UI builds itself from what you declare.

1. Add the name to `BlockType` in `types.ts`.
2. Add an entry to `BLOCKS`:

```ts
quote: {
  type: "quote",
  name: "Quote",
  icon: "❝",
  description: "A pulled-out quotation",
  fields: [
    { key: "text",   label: "Quote",  type: "textarea" },
    { key: "author", label: "Author", type: "text" },
  ],
  defaults: () => ({ text: "Stay hungry.", author: "Someone" }),
  toHtml: (p) => `<section class="block">
    <blockquote>${esc(p.text)}<cite>${esc(p.author)}</cite></blockquote>
  </section>`,
},
```

3. Add `"quote"` to `BLOCK_ORDER`, and style `blockquote` in `siteCss()`.
4. Add it to `AiBlock` and `toWords()` in `aiPage.ts`, or Claude refuses any page with one.

That's it — the palette button, the edit form and the export all appear on their own.

### Field types you can use

`text` · `textarea` · `link` (a plain URL) · `image` (upload, or a URL) · `pagelink` (dropdown of your pages, or a
custom URL) · `color` · `select` (needs `options`) · `number` (a slider; takes
`min`/`max`/`step`) · `list` (a repeater, like the feature cards)

## Safety note

All text people type is escaped with `esc()` before going into HTML, and link URLs go
through `escUrl()`. Keep using them — that's what stops someone's typed `<script>` from
running.

`escUrl()` calls `normalizeUrl()`, which works out what a typed link *means*:

| typed | becomes |
|---|---|
| `example.com`, `portal.example.co.uk/x` | `https://…` |
| `me@example.com` | `mailto:me@example.com` |
| `about.html`, `menu.pdf` | left alone (a file next to this one) |
| `#about`, `/about`, `./x` | left alone |
| `java⏎script:`, or any other control character inside | taken out first, then judged as below |
| `javascript:`, `data:`, anything else with a scheme | `#` — refused |

Only `http`, `https`, `mailto` and `tel` schemes are ever allowed through. The rule that
matters: **be generous about what people type, strict about what schemes run.** The
inspector shows what a link resolves to, so nothing is silently rewritten behind your
back.
