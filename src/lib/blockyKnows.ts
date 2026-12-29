/**
 * What Blocky knows about the app itself.
 *
 * One list, used twice: matched against questions here, and handed to Claude as
 * facts, so the two can't tell people different things.
 */
export const KNOWS: { ask: RegExp; say: string }[] = [
  {
    ask: /\b(publish|go live|online|share (?:it|my|the)|web address|link to my)\b/i,
    say: "Press Publish at the top right. You get a short address straight away, and publishing again updates that same page.",
  },
  {
    ask: /\b(domain|own (?:address|url))\b/i,
    say: "Publish also has options to put the site on your own Vercel or GitHub account, and a web address you own can be connected there.",
  },
  {
    ask: /\b(undo|go back|get (?:it|that) back|mistake)\b/i,
    say: "Press Ctrl+Z, or ⌘Z on a Mac. Everything I do can be undone too, with the button under my message.",
  },
  {
    ask: /\b(save|saved|lose|saving)\b/i,
    say: "Your site is kept in this browser as you work. Auto-save is in Settings, and signing in keeps a copy in your account for other computers.",
  },
  {
    ask: /\b(messages?|inbox|contact form|form)\b/i,
    say: "Add a Contact form block and publish. What people send turns up under Messages. You need to be signed in for that one.",
  },
  {
    ask: /\b(pictures?|images?|photos?|upload)\b/i,
    say: "Drop a picture file straight onto the page, or add an Image block and choose one in the Block tab.",
  },
  {
    ask: /\b(move|reorder|drag|order)\b/i,
    say: "Point at a block and drag the handle in its top right corner. Or tell me, like “move the questions up”.",
  },
  {
    ask: /\b(new page|another page|more pages|add (?:a )?pages?|pages)\b/i,
    say: "Press “+ Add page” at the top left. The menu at the top of your site is made from your pages.",
  },
  {
    ask: /\b(download|export|file)\b/i,
    say: "The ⋯ menu at the top right can download the whole site as one web page file. It opens here again too.",
  },
  {
    ask: /\b(links?|button go)\b/i,
    say: "Select some words on the page and press the link button that appears. For a button, click it and choose where it goes in the Block tab.",
  },
  {
    ask: /\b(edit|change|type) (?:the |my |some )?(?:text|words|writing)\b/i,
    say: "Click any words on the page and type. What you see is the site itself.",
  },
];

export const ABOUT_ME =
  "I can add, move and remove blocks, change colours, fonts and layout, and write words for your page. Try “add a contact form”, “make it dark green” or “move the questions up”.";
