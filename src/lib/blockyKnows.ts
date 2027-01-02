/**
 * What Blocky knows about the app itself.
 *
 * One list, used twice: matched against questions here, and handed to Claude as
 * facts, so the two can't tell people different things.
 */
/** Windows Blocky can put a button to under its answer, and what the button says. */
export const WINDOWS = {
  publish: "Open Publish",
  preview: "Open the preview",
  settings: "Open Settings",
  theme: "Open the Theme tab",
  visitors: "Open Visitors",
  versions: "Open Older versions",
  messages: "Open Messages",
  together: "Open Work together",
  handover: "Open Hand it over",
  download: "Download the site",
  account: "Open your account",
};
export type Window = keyof typeof WINDOWS;

/** Where everything is, in as few words as will do. Claude always gets this. */
export const MAP = `Where things are: top bar: Home (all their sites, templates, Pricing), undo and redo, phone view, Preview, Publish. The ⋯ menu: Save, Save a copy, Download as a file, Open a file, Messages, Older versions, Visitors, Work together, Hand it over, Settings, account. Left: the pages (click to open, double-click to rename, drag to reorder), + Add page, blocks to add. Right: Block (choices of the block they clicked), Theme (logo, colours, fonts), you. On a phone or tablet, all of that is in the bar along the bottom instead. On the page: click words to type, select words for bold, colour or a link, drag a block by its handle, drop a picture file on, paste a copied picture. Free: everything but logo, visitors, password, older versions (Plus), working together and handing over (Studio). Both cost nothing for now.`;

/** Things people ask for that a page of blocks can't do, and the nearest thing that can. */
export const CANNOT: { ask: RegExp; say: string }[] = [
  {
    ask: /\b(newsletter|mailing list|collect (?:\w+ )?emails|subscribe)\b/i,
    say: "There's no mailing list here. A contact form is the nearest thing: say in its heading that people can write to join, and their addresses turn up under Messages.",
  },
  {
    ask: /\b(cart|checkout|basket|(?:can|could|want to|to) (?:i |we |you )?sell|vouchers?|sell (?:\w+ ){0,4}online|(?:take|pay|paying|payments?|order(?:ing)?|orders) (?:\w+ ){0,4}(?:online|card|website|site|paypal|apple pay)|online (?:shop|store|orders?|ordering|payments?)|delivery app|deposits?)\b/i,
    say: "There's no shopping cart or online payment here. The nearest thing is a price list, with a button that goes to a shop or payment page you have somewhere else, or a contact form for orders.",
  },
  {
    ask: /\b(play (?:\w+ ){0,2}(?:music|songs?|sounds?)|music (?:\w+ ){0,3}(?:play|background|opens?|loads?)|background music|sound effects?|add (?:some )?music)\b/i,
    say: "I can't make the page play music. You could add a video block that goes to your song.",
  },
  {
    ask: /\b(translat\w+|(?:in|into) (?:spanish|french|german|italian|romanian|portuguese|polish|dutch|turkish|arabic|chinese|japanese|welsh|another language|other languages?)|two languages|language button)\b/i,
    say: "Translating is more than I can do on my own. Click the words to type them in another language, and set the site's language in Settings.",
  },
  {
    ask: /\b(animat\w+|confetti|snow(?:ing|flakes)?|move around|spin(?:ning)?|bounc\w+|fly in|slide in|sparkl\w+|flash(?:ing)?|games?(?! ?ing)|cursor|pop ?ups?)\b/i,
    say: "Things that move, pop up or play aren't something the blocks can do. I can make it bolder, though. Try “make it look cool”.",
  },
  {
    ask: /\b(google map|(?:a|the|interactive) map|map (?:of|to|with|showing|so))\b/i,
    say: "I can't put a live map on the page. I can add a part on how to find you, and a button can go to your place on a map site.",
  },
  {
    ask: /\b(instagram feed|insta feed|twitter feed|facebook feed|(?:show|link up|connect|pull in|sync) (?:\w+ ){0,3}(?:insta\w*|facebook|twitter|tiktok)|live ?chat|chat ?bot|chat box|comments?(?: section)?|log ?ins?|password|members? (?:area|only)|like button|follower\w*)\b/i,
    say: "The page can't do that by itself. A button can go to your Instagram, Facebook or anywhere else, and a contact form lets people write to you.",
  },
  {
    ask: /\b(order (?:me|us)|print (?:me|us|\d+|some|the|out|my|our)|printed|business cards|flyers|leaflets|posters?|homework|call (?:my|the)|phone (?:my|the)|book me|email (?:my|the|all|every)\w*|post (?:it|this|on)|run (?:my|our|some) ads?|advert\w*)\b/i,
    say: "That's outside what I can do. I only build the page you're looking at, and I'm good at that.",
  },
  {
    ask: /\b(calendar|live availability|time ?slots?|see (?:which|what) tables|booking system|opentable)\b/i,
    say: "There's no live calendar here. A contact form works for bookings: people send the day and time, and you write back.",
  },
  {
    ask: /\b((?:separate|another|new|second|extra|different|own|other) (?:\w+ )?pages?|pages? (?:just )?for (?:the |our |my )?\w+|add (?:a )?pages?)\b/i,
    say: "Say “add a page called Menu” and I'll make it, or press “+ Add page” at the top left. Then ask me to fill it.",
  },
];

export const KNOWS: { ask: RegExp; say: string; open?: Window }[] = [
  {
    ask: /\b(?:(?:can|do|could|will) you (?:make|build|write|design|do) (?:me )?(?:a |an |the )?(?:whole |full |entire |complete )*(?:web ?)?sites?|(?:make|build) a whole (?:web ?)?site)\b/i,
    say: "Yes. Say “make a website for a bakery called Olive & Rye” and I'll build the whole thing: pages, words, colours and pictures. Say “a page for” if you only want one. The more you tell me, the more it sounds like you.",
  },
  {
    ask: /\b(publish|go(?:es)? live|live|online|(?:on|onto) the (?:internet|web|net)|out there|share (?:it|my|the)|web address|link to my)\b/i,
    say: "Press Publish at the top right. You get a short address straight away, and publishing again updates that same page.",
    open: "publish",
  },
  {
    ask: /\b(domain|own (?:address|url))\b/i,
    say: "Publish also has options to put the site on your own Vercel or GitHub account, and a web address you own can be connected there.",
    open: "publish",
  },
  {
    ask: /\b(undo|go back|get (?:it|that) back|mistake)\b/i,
    say: "Press Ctrl+Z, or ⌘Z on a Mac. Everything I do can be undone too, with the button under my message.",
  },
  {
    ask: /\b(save|saved|lose|saving|remember|close (?:the|this|my))\b/i,
    say: "Your site is kept in this browser as you work. Auto-save is in Settings, and signing in keeps a copy in your account for other computers.",
  },
  {
    ask: /\b(reviews? (?:us|link|button|page|block)|ratings?|rate (?:us|me|my)|(?:leave|get|more|google|tripadvisor|ask for) (?:\w+ ){0,2}reviews?)\b/i,
    say: "Add a Review us block. People press a star right on your page and write their email. It works without signing in, and once you do, it all turns up under Messages. Press one in the editor to rate it yourself. Each person can rate once every 30 days. The average shows on the page. Comments do too, once you open one in Messages and press “Show on the page”. You can turn either off in the Block tab. To send them to Google too, add a place in the Block tab and paste the address of your review page. To find it, open your Business Profile and look for “Ask for reviews” to get the link.",
  },
  {
    ask: /\b(messages?|inbox|contact form|form)\b/i,
    say: "Add a Contact form block and publish. What people send turns up under Messages. You need to be signed in for that one.",
    open: "messages",
  },
  {
    ask: /\b(pictures?|images?|photos?|upload)\b/i,
    say: "Say “find a picture of a sunny kitchen” and I'll show you some from the web that are free to use. For one of your own, copy it and press ⌘V or Ctrl+V on the page, or drop the file onto it.",
  },
  {
    ask: /\b(move|reorder|drag|order)\b/i,
    say: "Point at a block and drag the handle in its top right corner. Or tell me, like “move the questions up”.",
  },
  {
    ask: /\b(new page|another page|more pages|add (?:a )?pages?|pages)\b/i,
    say: "Press “+ Add page” at the top left, or say “add a page called Menu”. The menu at the top of your site is made from your pages.",
  },
  {
    ask: /\b(download|export|file)\b/i,
    say: "The ⋯ menu at the top right can download the whole site as one web page file. It opens here again too.",
    open: "download",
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

/** Matched only against questions that nothing above answered. */
KNOWS.unshift(
  {
    ask: /\b(?:(?:find|search|look for|get|download) (?:\w+ ){0,4}(?:pictures?|images?|photos?)|(?:pictures?|images?|photos?) (?:\w+ ){0,2}(?:from|on|off) the (?:web|internet))\b/i,
    say: "Say “find a picture of a sunny kitchen” and I'll show you some from the web that are free to use. Click one and it goes on the page.",
  },
  {
    ask: /\b((?:words|text|writing|title|name) (?:\w+ ){0,3}(?:on top of|over|on) (?:\w+ ){0,2}(?:picture|photo|it)|(?:picture|photo) (?:\w+ ){0,3}(?:behind|as the background)|background (?:picture|photo|image))\b/i,
    say: "Click the picture, and in the Block tab set “Words on the picture” to where you want them. Then type right on it. To put a picture behind any other block, use “Behind this block” near the end of the Block tab.",
  },
  {
    ask: /\b((?:picture|photo|image) (?:\w+ ){0,3}(?:on one side|beside|next to)|side by side)\b/i,
    say: "Add the “Picture and words” block. It puts them side by side, and one above the other on a phone. The Block tab says which side the picture is on, or puts it behind the words.",
  },
  {
    ask: /\b((?:section|block|part|stripe|band) (?:\w+ ){0,3}(?:background|colou?r)|background (?:\w+ ){0,3}(?:section|block|part))\b/i,
    say: "Click the block, and near the end of the Block tab choose what's behind it: a colour or a picture, right across the screen.",
  },
  {
    ask: /\b(?:(?:resize|size of|bigger|smaller|crop|taller|shorter|wider) (?:\w+ ){0,3}(?:pictures?|images?|photos?)|(?:pictures?|images?|photos?) (?:\w+ ){0,3}(?:size|bigger|smaller|taller|shorter|wider))\b/i,
    say: "Click the picture, then drag one of its bottom corners to make it bigger or smaller, or its bottom edge to make it taller or shorter. The Block tab has a frame for it too.",
  },
  {
    ask: /\b(myself|always have to|without you|by hand|on my own)\b/i,
    say: "You can do all of it yourself. Click any words to change them, click a block for its choices, and use the Theme tab for colours and fonts.",
  },
  {
    ask: /\b(start (?:over|again|afresh)|from scratch|delete everything|wipe it)\b/i,
    say: "Press Home at the top left, then Start a new one for an empty site. You can also pick a template there, or tell me what you're making. Save this one first if you want to keep it.",
  },
  {
    ask: /\b((?:did|have) you (?:just )?(?:do|done|change|changed)|where did|disappeared|has gone|it was there)\b/i,
    say: "What I changed is in my messages here, each with its own Undo. Ctrl+Z, or ⌘Z on a Mac, goes back a step at a time too.",
  },
  {
    ask: /\b(what happens when|(?:click|press|tap)(?:s|ing)? (?:\w+ )?button)\b/i,
    say: "Click the button on the page, and choose where it goes in the Block tab: one of your pages, a web address, an email or a phone number.",
  },
  {
    ask: /\b(free|pay|paying|cost\w*|price of (?:this|the app)|how much is (?:this|it)|charge\w*|subscription|expensive|a month|money)\b/i,
    say: "It's free to use right now, and nothing here charges you. Plus and Studio are free for now too: press Get it under Pricing on the home page, or in Settings.",
  },
  {
    ask: /\b(google|search engines?|seo|people find|show up|findable|come up when)\b/i,
    say: "Once it's published, search engines can find it by themselves, though it can take days or weeks. In Settings you can write the description they show.",
    open: "settings",
  },
  {
    ask: /\b(how many (?:people|visitors|views|customers)|visitors|views|stats|statistics|who(?:s| has|s been)? (?:visited|looked|seen|looking))\b/i,
    say: "Press the dots at the top, then Visitors. It shows how many people came each day and where they came from. It's part of Plus, which is free for now.",
    open: "visitors",
  },
  {
    ask: /\b(slow|broken|not working|doesnt work|isnt working|wont (?:work|load|open|save|let)|keeps? (?:crashing|freezing)|bug|glitch\w*|stuck|frozen)\b/i,
    say: "Sorry about that. Try reloading the page: your work is kept in this browser. If something looks wrong after a change, Ctrl+Z or ⌘Z takes it back.",
  },
  {
    ask: /\b(phone (?:someone|you|if)|who do i (?:phone|call|ring|ask|speak)|support|help ?line|real person|human|someone to (?:help|talk))\b/i,
    say: "There's nobody to ring, but I'm always here. If a change goes wrong, Undo takes it back, and your published page stays up.",
  },
  {
    ask: /\b(install|home ?screen|(?:app|play) store|without (?:the |any )?(?:internet|wi-?fi)|(?:work|use|open|edit|build)\w* (?:\w+ ){0,3}offline)\b/i,
    say: "You can install me and everything else here as an app: press Install the app, in the ⋯ menu. It gets its own icon, and opens without the internet. Publishing and signing in still need it.",
  },
  {
    ask: /\b(phones?|mobile|tablet|ipad)\b/i,
    say: "Your site fits itself to phones on its own. The phone button at the top shows you how it'll look. You can build on a phone as well: everything from the sides is in the bar along the bottom.",
    open: "preview",
  },
  {
    ask: /\b(logo|favicon|icon)\b/i,
    say: "Open the Theme tab and choose your logo at the top. It's part of Plus, which is free for now. It goes at the top of every page and in the browser tab. Settings can put an emoji in the tab instead.",
    open: "theme",
  },
  {
    ask: /\b(password\w*|lock (?:it|the|my)|only (?:my |some |certain )?(?:friends|family|people|members|guests) (?:can )?(?:see|open|get))\b/i,
    say: "Publish it, then press Published at the top and choose Password. Only people who know it can open the page. It's part of Plus, which is free for now.",
    open: "publish",
  },
  {
    ask: /\b((?:older|old|earlier|previous|last) versions?|version history|how (?:it|the site|my site) (?:was|looked) (?:before|yesterday|last week|earlier)|(?:deleted|lost) (?:my|a|the) (?:whole )?(?:site|website)|(?:yesterday|last week)s? (?:version|one))\b/i,
    say: "Press the dots at the top, then Older versions, to go back to how it was in the last 30 days. A site you deleted is on the home page, under Deleted. Both are part of Plus, which is free for now.",
    open: "versions",
  },
  {
    ask: /\b(who can see|private|secret|public|anyone (?:see|find)|everyone see|safe|steal|copy it)\b/i,
    say: "Nobody sees it until you publish. After that, anyone with the address can, unless you put a password on it under Publish. Settings can ask search engines to leave it out.",
  },
  {
    ask: /\b((?:work|edit|do) (?:on )?(?:it |this )?(?:together|with)|my (?:friend|mate|brother|sister|wife|husband|partner|son|daughter|staff) (?:\w+ ){0,2}(?:edit|change|help|work)|two people|same time)\b/i,
    say: "Press the dots at the top, then Work together, and send them the link. Up to five people can work on a site. It's part of Studio, which is free for now. To give a site away for good, it's Hand it over, in the same place.",
    open: "together",
  },
  {
    ask: /\b(other (?:computer|laptop|phone)|different (?:computer|laptop|phone)|(?:at|from) (?:home|work|school)|another (?:computer|device|laptop)|account|sign ?in|log ?in)\b/i,
    say: "Sign in, and your saved sites are there on any computer. Without that, they stay in this browser.",
    open: "account",
  },
  {
    ask: /\b(delete (?:the|my) (?:whole )?(?:site|website|account)|take (?:it|the site) (?:down|offline)|unpublish|close (?:it|the site))\b/i,
    say: "To take a site off the internet, press Publish and take it down there. To delete it, use the ✕ on its card on the home page. It stays under Deleted for 30 days.",
    open: "publish",
  },
);

export const ABOUT_ME =
  "I can add, move and remove blocks and pages, change colours, fonts and layout, and write words for your page. Try “add a contact form”, “make it dark green” or “move the questions up”.";
