import { designFor } from "./blockyDesigns";
import { DEFAULT_THEME, newBlock } from "./blocks";
import { finished } from "./finish";
import { richToText, sanitizeRich } from "./sanitize";
import { fromShelf } from "./shelf";
import { newId, newPage } from "./site";
import type { Block, BlockProps, BlockType, Page, Site, Theme } from "./types";

/**
 * The words Blocky can write without asking anybody.
 *
 * It isn't a language model. It works out what sort of site this is, and has
 * something decent to say about each sort. That's instant, free, and works with
 * nothing switched on; anything that needs actual thought goes to Claude.
 *
 * Nothing here states a fact it can't know, like a year or an award: a wrong one
 * would go online under somebody's name. Prices have to be made up, so whoever
 * asks for them is told to check.
 */
type Subject = {
  id: string;
  match: RegExp;
  theme: Partial<Theme>;
  heads: string[];
  subs: string[];
  button: string;
  about: string[];
  cardsTitle: string;
  cards: [icon: string, title: string, body: string][];
  pricesTitle: string;
  prices: [name: string, detail: string, price: string][];
  faq: [question: string, answer: string][];
};

const WARM = { bg: "#fbf6ee", text: "#2b2018", muted: "#7a6a5c" };
const NIGHT = { bg: "#12131a", text: "#f3f4f6", muted: "#a1a6b4" };

const SUBJECTS: Subject[] = [
  {
    id: "bakery",
    match: /\b(baker\w*|bread|cakes?|pastr\w+|cupcakes?|cookies?|donuts?|patisserie)\b/gi,
    theme: { ...WARM, accent: "#b45309", headingFont: "palatino", radius: 14 },
    heads: ["Warm from the oven", "Good bread, and the cake after it", "Baked here, eaten on the way home"],
    subs: ["Bread, pastries and cakes made by hand{where}.", "Come in for a loaf. Leave with a loaf and something sweet."],
    button: "See what's baking",
    about: [
      "We bake in small batches, so what's on the shelf is fresh and what's gone is gone. Come early if you have a favourite.\n\nNeed a cake for a birthday, or bread for a crowd? Tell us what you have in mind and we'll work it out together.",
      "Flour, water, salt and time. Most of what we do is waiting for dough to be ready, and not rushing it when it isn't.\n\nThe rest is cake, which needs no explaining.",
    ],
    cardsTitle: "On the shelf",
    cards: [["🍞", "Bread", "Proper crusts, soft middles, and a slice that holds its butter."], ["🥐", "Pastries", "Flaky, golden and best before you get home."], ["🎂", "Cakes to order", "Birthdays, weddings, or a Tuesday that needs one."]],
    pricesTitle: "Favourites",
    prices: [["Sourdough loaf", "Slow-risen, dark crust", "€5"], ["Butter croissant", "", "€2.50"], ["Slice of cake", "Ask what's out today", "€4"], ["Birthday cake", "Ordered ahead", "from €35"]],
    faq: [["Can I order a cake?", "Yes. Send us a message with the date, how many people it's for and any flavours you love or can't have."], ["Do you have anything without gluten or nuts?", "Ask us before you buy. We'll tell you exactly what's in everything."], ["What time should I come?", "The earlier you come, the more there is to choose from."]],
  },
  {
    id: "restaurant",
    match: /\b(restaurants?|bistro|diner|pizz\w+|sushi|tacos?|burgers?|kitchen|food ?trucks?|catering|food|eat)\b/gi,
    theme: { ...WARM, accent: "#b4532a", headingFont: "palatino", radius: 6, maxWidth: 860, spacing: 32 },
    heads: ["Come hungry", "Good food, no fuss", "Pull up a chair"],
    subs: ["Honest cooking and a table with your name on it{where}.", "A short menu, cooked properly, and people who are glad you came."],
    button: "Book a table",
    about: [
      "We keep the menu short so everything on it gets the attention it deserves. It changes when the seasons do.\n\nCome as two or come as ten. Tell us if there's something you can't eat, and we'll cook around it.",
      "It starts with good ingredients, and then with not getting in their way.\n\nStay for one plate or the whole evening. Nobody will hurry you.",
    ],
    cardsTitle: "Why people come back",
    cards: [["🍽️", "A short menu", "Fewer dishes, each one done well."], ["🌿", "Cooked in season", "What's good right now is what's on the plate."], ["🕯️", "No hurry", "The table is yours for as long as you want to talk."]],
    pricesTitle: "The menu",
    prices: [["Soup of the day", "With warm bread", "€7"], ["Roast vegetables", "Herbs, lemon, good oil", "€13"], ["Slow-cooked beef", "With mash and gravy", "€19"], ["Chocolate tart", "And a spoon each", "€7"]],
    faq: [["Do I need to book?", "It's the only way to be sure of a table, especially at weekends. You're welcome to try your luck too."], ["Can you cook for allergies?", "Tell us when you book and again when you sit down, and we'll go through the menu with you."], ["Do you take big groups?", "Yes. Send us a message with the date and how many of you there are."]],
  },
  {
    id: "cafe",
    match: /\b(caf[eé]s?|coffee\w*|espresso|tea ?(?:house|room|shop)|brunch)\b/gi,
    theme: { ...WARM, accent: "#7c4a2d", headingFont: "serif", radius: 16 },
    heads: ["Coffee first", "Your new usual", "A good cup and a quiet corner"],
    subs: ["Proper coffee and something to go with it{where}.", "Stay for an hour or take it with you."],
    button: "See the menu",
    about: ["Some people come for the coffee and some for the window seat. Both are good reasons.\n\nBring a book, a laptop or a friend. We'll bring the rest.", "We take the coffee seriously and very little else.\n\nThere's always cake on the counter, and usually somewhere to sit."],
    cardsTitle: "What you'll find",
    cards: [["☕", "Coffee made with care", "However you take it, and no raised eyebrows."], ["🥪", "Something to eat", "Breakfast, lunch, and the bit in between."], ["🪴", "Room to stay", "Sit down, spread out, get comfortable."]],
    pricesTitle: "The menu",
    prices: [["Espresso", "", "€2"], ["Flat white", "Any milk you like", "€3.20"], ["Toasted sandwich", "Cheese, and more cheese", "€6"], ["Cake", "Whatever's on the counter", "€3.80"]],
    faq: [["Can I work from here?", "Of course. If it's busy, sharing a table is appreciated."], ["Are dogs welcome?", "Ask at the counter, and expect them to be made a fuss of."], ["Do you do takeaway?", "Yes, everything on the menu travels."]],
  },
  {
    id: "bar",
    match: /\b(bars?|pubs?|brewer\w+|beers?|wines?|cocktails?|nightclubs?|club nights?|djs?)\b/gi,
    theme: { ...NIGHT, accent: "#d97706", headingFont: "futura", radius: 8 },
    heads: ["The night starts here", "One more before home", "Good drinks, better company"],
    subs: ["Drinks, music and people worth meeting{where}.", "Come for one. You know how it goes."],
    button: "See what's on",
    about: ["Low lights, good music, and a bar you can actually get served at.\n\nHaving a party? Tell us the date and how many of you there are, and we'll keep you a corner."],
    cardsTitle: "What to expect",
    cards: [["🍸", "Drinks made properly", "The classics, and a few we came up with."], ["🎶", "Music you can talk over", "Until later, when you can't."], ["🎉", "Room for a party", "Birthdays, leaving dos, or no reason at all."]],
    pricesTitle: "At the bar",
    prices: [["Draught beer", "Ask what's on", "€5"], ["House wine", "Red, white or pink", "€6"], ["Cocktails", "The classics, and ours", "€10"], ["Alcohol-free", "Every bit as nice", "€5"]],
    faq: [["Can I book a table?", "Yes, send a message with the night and how many of you there are."], ["Can we have a party here?", "Please do. Get in touch and we'll sort out the details."]],
  },
  {
    id: "beauty",
    match: /\b(hair\w*|barbers?|salons?|beauty|nails?|make-?up|spa|massages?|lashes|skincare)\b/gi,
    theme: { accent: "#be5a83", bg: "#fffafb", text: "#2d1f27", muted: "#7d6b74", headingFont: "garamond", radius: 20 },
    heads: ["Walk out feeling like you", "A little time that's just yours", "Sit back, we've got this"],
    subs: ["Hair and beauty by people who listen first{where}.", "Tell us what you want. We'll tell you honestly how to get there."],
    button: "Book a visit",
    about: ["Every visit starts with a chat about what you'd like, what suits you, and how much time you want to spend on it at home.\n\nThen you sit back, and we get on with it."],
    cardsTitle: "What we do",
    cards: [["✂️", "Cuts and styling", "A shape that still works after you've washed it."], ["🎨", "Colour", "From barely there to impossible to miss."], ["🧖", "Treatments", "An hour off, with benefits."]],
    pricesTitle: "Prices",
    prices: [["Cut and finish", "", "€35"], ["Short cut", "", "€20"], ["Colour", "Depends on length", "from €60"], ["Treatment", "Thirty minutes", "€30"]],
    faq: [["How do I book?", "Send us a message with a day that suits you and what you'd like done."], ["What if I need to cancel?", "No problem. Let us know as early as you can so someone else can have the slot."], ["I don't know what I want. Can you help?", "That's half the job. Bring a picture, or don't, and we'll talk it through."]],
  },
  {
    id: "fitness",
    match: /\b(gyms?|fitness|yoga|pilates|personal train\w+|workouts?|crossfit|boxing|martial arts|dance|dancing)\b/gi,
    theme: { accent: "#0f766e", headingFont: "futura", radius: 10 },
    heads: ["Start where you are", "Stronger than last week", "Show up. We'll help with the rest"],
    subs: ["Classes for every level, taught by people who remember your name{where}.", "No mirrors to impress and nobody to keep up with."],
    button: "Try a class",
    about: ["You don't need to be fit to start. You need to turn up, and we'll take it from there.\n\nEvery class has an easier version and a harder one, so beginners and regulars train side by side."],
    cardsTitle: "How it works",
    cards: [["👋", "Come and try", "One class to see if you like us."], ["🗓️", "Find your rhythm", "Pick the days that fit your week."], ["💪", "Keep going", "We'll notice how far you've come before you do."]],
    pricesTitle: "Prices",
    prices: [["One class", "Drop in", "€12"], ["Ten classes", "Use them when you like", "€99"], ["Monthly", "Come as often as you want", "€59"]],
    faq: [["I'm a complete beginner. Is that all right?", "It's more than all right. Say hello when you arrive and we'll look after you."], ["What should I bring?", "Comfortable clothes, water, and a towel."], ["Can I stop when I want?", "Send us a message and we'll sort it out."]],
  },
  {
    id: "pets",
    match: /\b(pets?|dogs?|cats?|vets?|puppy|puppies|kittens?|grooming|animals?|horses?)\b/gi,
    theme: { accent: "#15803d", bg: "#fbfdf9", font: "rounded", radius: 18 },
    heads: ["Happy tails start here", "They'll be glad you found us", "Looked after like our own"],
    subs: ["Kind, patient care for the ones who can't tell you about their day{where}.", "Because you'd do it all yourself if you had the time."],
    button: "Say hello",
    about: ["Every animal is different, so we start by getting to know yours: what they love, what scares them, and which treat works.\n\nYou'll always hear how it went, usually with a picture."],
    cardsTitle: "How we help",
    cards: [["🐾", "Gentle hands", "We go at their pace, not ours."], ["🦴", "Their routine, kept", "Same food, same walks, same silly nickname."], ["📷", "News while you're away", "So you can stop wondering."]],
    pricesTitle: "Prices",
    prices: [["A walk", "About an hour", "€15"], ["A visit at home", "Food, water and company", "€12"], ["A full day", "", "€30"]],
    faq: [["My pet is nervous. Can you help?", "Yes. We'll meet first, somewhere they feel safe, and take it slowly."], ["Can we meet before I decide?", "We'd rather you did. Send a message and we'll find a time."]],
  },
  {
    id: "photo",
    match: /\b(photo(?:graph\w*)?s?|portfolio|artists?|paint(?:er|ings?)|illustrat\w+|design(?:er|s)?|art|gallery|film ?maker|architect\w*)\b/gi,
    theme: { accent: "#111827", bg: "#fafaf9", text: "#171717", muted: "#737373", headingFont: "garamond", radius: 2, maxWidth: 980, spacing: 40 },
    heads: ["Work worth a second look", "Made slowly, on purpose", "Pictures first, words later"],
    subs: ["A few things I've made, and a way to get in touch about yours.", "Selected work, and what I'm doing now."],
    button: "See the work",
    about: ["I like projects with a good reason behind them, and people who care how things turn out.\n\nIf you have something in mind, tell me about it. The earlier the better: that's when the interesting decisions are."],
    cardsTitle: "What I do",
    cards: [["💡", "Start with the idea", "We talk about what it's for before how it looks."], ["🖼️", "Make it", "You see it as it takes shape, not just at the end."], ["📦", "Hand it over", "Everything you need, ready to use."]],
    pricesTitle: "Ways to work together",
    prices: [["A single piece", "One idea, done well", "from €250"], ["A full project", "From first talk to finished work", "from €900"], ["Something else", "Tell me about it", "Ask"]],
    faq: [["Are you taking on work?", "Send me a message with what you need and when, and I'll tell you honestly."], ["How does it start?", "With a conversation. No forms, no commitment."]],
  },
  {
    id: "music",
    match: /\b(bands?|music\w*|singers?|songs?|albums?|gigs?|concerts?|orchestra|choirs?|guitar|piano|podcasts?)\b/gi,
    theme: { ...NIGHT, accent: "#db2777", headingFont: "impact", radius: 4 },
    heads: ["Louder in person", "Turn it up", "Play this one twice"],
    subs: ["New music, next dates, and how to book us{where}.", "Listen here. Then come and hear it properly."],
    button: "Get in touch",
    about: ["The recordings are good. The room is better: the bits we make up, the songs we haven't finished, and everybody singing the wrong words.\n\nCome and stand near the front."],
    cardsTitle: "What's going on",
    cards: [["🎧", "Listen", "Start with the newest one."], ["🎟️", "Come along", "See where we're playing next."], ["📣", "Book us", "Parties, festivals, and rooms with bad acoustics."]],
    pricesTitle: "Next dates",
    prices: [["Your first date", "The place, the town", "20:00"], ["Your second date", "The place, the town", "19:30"], ["Your third date", "The place, the town", "21:00"]],
    faq: [["Do you play private parties?", "Send us the date and the place, and we'll talk."], ["Where can I hear more?", "Get in touch and we'll point you to everything we've put out."]],
  },
  {
    id: "event",
    match: /\b(weddings?|birthdays?|party|parties|events?|festivals?|conference|reunion|celebrat\w+|invitation)\b/gi,
    theme: { accent: "#9d5c63", bg: "#fffaf7", text: "#33272a", muted: "#85736f", headingFont: "garamond", radius: 12 },
    heads: ["Save the date", "We'd love you to be there", "Come and celebrate"],
    subs: ["Everything you need to know, all in one place{where}.", "When, where, and what to wear on your feet if there's dancing."],
    button: "Let us know you're coming",
    about: ["We wanted everyone we love in one room, and this is our excuse.\n\nThis page has the plan for the day and how to find us. If something isn't here, just ask."],
    cardsTitle: "Good to know",
    cards: [["📍", "Where", "Put the address here, and where to park."], ["🕓", "When", "Doors, dinner, dancing."], ["👗", "What to wear", "Something you can dance in."]],
    pricesTitle: "The plan",
    prices: [["Arrive", "Find a drink and a friend", "15:00"], ["The main part", "Bring tissues", "16:00"], ["Dinner", "", "18:30"], ["Dancing", "Until it stops", "20:30"]],
    faq: [["Can I bring someone?", "Tell us when you reply, so there's a seat for them."], ["Are children welcome?", "Ask us and we'll let you know what's planned for them."], ["I can't eat everything. What do I do?", "Put it in your reply and we'll make sure there's something good for you."]],
  },
  {
    id: "repair",
    match: /\b(repairs?|bikes?|bicycles?|garage|mechanics?|plumb\w+|electric\w+|builders?|build(?:ing)? (?:company|firm)|carpent\w+|handyman|roof\w*|clean(?:er|ers|ing)|garden(?:er|ing)|landscap\w+|movers?|removals)\b/gi,
    theme: { accent: "#1d4ed8", font: "system", radius: 8 },
    heads: ["Fixed properly, first time", "Tell us what's wrong", "The job done, and the mess gone"],
    subs: ["Straight answers and tidy work{where}.", "You'll know what it costs before we start."],
    button: "Ask for a price",
    about: ["Tell us what's going on, with a picture if you can. We'll say what we think it is, what it'll take, and whether it's worth doing at all.\n\nThen we turn up when we said we would, which people tell us is the best part."],
    cardsTitle: "How it works",
    cards: [["💬", "Tell us the problem", "A few words and a photo is plenty."], ["🧾", "Get a clear price", "Before anything starts, not after."], ["🔧", "We sort it", "And leave the place as we found it."]],
    pricesTitle: "Rough prices",
    prices: [["A quick look", "We'll tell you what it needs", "€25"], ["Small jobs", "In and out", "from €50"], ["Bigger jobs", "Priced once we've seen it", "Ask"]],
    faq: [["How soon can you come?", "Send a message with what's wrong and we'll tell you the first day we have."], ["Will I know the price first?", "Yes. If something changes once we've started, we stop and ask."]],
  },
  {
    id: "teaching",
    match: /\b(tutor\w*|teach\w*|lessons?|courses?|schools?|class(?:es|room)?|learn\w*|coach\w*|homework|maths?|languages?|nursery|kindergarten)\b/gi,
    theme: { accent: "#4f46e5", font: "rounded", radius: 16 },
    heads: ["It clicks when it's explained well", "Learning that sticks", "Ask the question you didn't dare to"],
    subs: ["Patient teaching at the speed that suits you{where}.", "For people who were told they were bad at this."],
    button: "Book a first lesson",
    about: ["Most people who struggle weren't bad at the subject. They missed one step, and everything after it was built on the gap.\n\nSo we find the gap first. The rest usually goes faster than anyone expected."],
    cardsTitle: "What it's like",
    cards: [["🔍", "Find the gap", "We start by finding out what you already know."], ["🧩", "One step at a time", "Nothing new until the last thing makes sense."], ["🎯", "Aim at something", "An exam, a trip, or just being able to."]],
    pricesTitle: "Lessons",
    prices: [["First lesson", "To see if we get on", "€15"], ["One hour", "", "€30"], ["Ten hours", "Spread however you like", "€270"]],
    faq: [["Is it online or in person?", "Tell us what suits you when you write."], ["What if I'm really behind?", "Then there's plenty we can do. Being behind is why most people come."]],
  },
  {
    id: "club",
    match: /\b(clubs?|robot\w*|teams?|football|chess|scouts?|society|association|volunteers?|charit\w+|community|non-?profit|church)\b/gi,
    theme: { accent: "#dc2626", headingFont: "futura", radius: 10 },
    heads: ["Come and join in", "Better together", "There's a place for you here"],
    subs: ["Meet the people, see what we do, and come along{where}.", "You don't need to know anything yet. That's what the rest of us are for."],
    button: "Join us",
    about: ["Some of us have done this for years and some started last week. Nobody minds which one you are.\n\nCome along once and see what it's like. Bring a friend if that makes it easier."],
    cardsTitle: "What we get up to",
    cards: [["🤝", "Meet up", "Regularly, and with snacks when we remember."], ["🛠️", "Make things happen", "Everybody gets a real job, not a chair at the back."], ["🏆", "Show it off", "Competitions, open days, and proud parents."]],
    pricesTitle: "When we meet",
    prices: [["Every week", "Your day and place", "17:00"], ["Open day", "Everyone welcome", "10:00"]],
    faq: [["Do I need any experience?", "None. Somebody will show you, and then you'll show somebody else."], ["Can I just come and look?", "Yes. Send us a message so we know to watch out for you."], ["Does it cost anything?", "Ask us and we'll tell you how it works."]],
  },
  {
    id: "stay",
    match: /\b(hotels?|holiday|cottages?|bed and breakfast|b&b|guest ?house|cabins?|camp(?:ing|site)|apartments?|rental|villa|travel|tours?|guides?)\b/gi,
    theme: { accent: "#0e7490", bg: "#f8fbfb", text: "#17282d", muted: "#637a80", headingFont: "palatino", radius: 14, maxWidth: 900 },
    heads: ["Somewhere to slow down", "Stay a little longer", "Leave the alarm at home"],
    subs: ["A quiet place to stay, and plenty to do nearby{where}.", "Bring a book. You'll have time to read it."],
    button: "Ask about dates",
    about: ["Wake up when you like. There's coffee, a view, and nowhere you have to be.\n\nWhen you do feel like going out, ask us. We'll tell you where we go, which isn't always what's in the guidebook."],
    cardsTitle: "While you're here",
    cards: [["🛏️", "Sleep well", "Good beds, thick curtains, no traffic."], ["🥾", "Go exploring", "Walks that start at the front door."], ["🍳", "Eat something good", "Here, or where we'd go ourselves."]],
    pricesTitle: "Prices",
    prices: [["A night in the week", "", "€80"], ["A weekend night", "", "€95"], ["A whole week", "", "€500"]],
    faq: [["How do I book?", "Send us the dates you'd like and we'll tell you what's free."], ["Can I bring my dog?", "Ask when you write, and tell us their name."], ["What time can we arrive?", "Tell us your plans and we'll do our best to fit them."]],
  },
  {
    id: "shop",
    match: /\b(shops?|stores?|boutique|sell\w*|handmade|jewel\w+|cloth\w+|flowers?|florist|candles?|bookshop|books?|market|products?)\b/gi,
    theme: { accent: "#a21caf", radius: 14 },
    heads: ["Things you'll want to keep", "Small shop, good taste", "Find something you'll love"],
    subs: ["Chosen with care, wrapped with too much paper{where}.", "Presents for other people. Or not."],
    button: "Come and look",
    about: ["We only sell things we'd have at home ourselves, which is a good rule and a terrible way to save money.\n\nLooking for something in particular? Ask. If we don't have it, we might know who does."],
    cardsTitle: "Why shop with us",
    cards: [["🎁", "Presents sorted", "Tell us who it's for and we'll help you choose."], ["🧵", "Made to last", "Picked for how it'll look in ten years."], ["💌", "Wrapped for you", "So it's ready to give."]],
    pricesTitle: "Some favourites",
    prices: [["Something small", "A nice little extra", "€8"], ["Something lovely", "Our most popular", "€24"], ["Something special", "For somebody who deserves it", "€60"]],
    faq: [["Can I return something?", "Get in touch and we'll explain how it works for what you bought."], ["Do you send things by post?", "Ask us, and tell us where you are."]],
  },
  {
    id: "tech",
    match: /\b(apps?|software|start-?ups?|develop\w+|programm\w+|coding|saas|websites? (?:design|develop)\w*|freelance\w*|agency|consult\w+|accountan\w+|law(?:yer|yers)?|business|company)\b/gi,
    theme: { accent: "#2563eb", radius: 12, maxWidth: 880 },
    heads: ["Less fuss, more done", "The simple way to get it sorted", "We take care of the hard part"],
    subs: ["Clear advice and work you can rely on{where}.", "Tell us what you're trying to do. We'll help you do it."],
    button: "Talk to us",
    about: ["Most problems are simpler than they look, once somebody has listened to all of it.\n\nSo that's how we start. Then you get a plan in plain words, a price, and one person to call."],
    cardsTitle: "What you get",
    cards: [["💬", "Plain words", "No jargon, and no surprise in the small print."], ["⚡", "Quick answers", "From someone who knows your name."], ["🧭", "A clear plan", "What happens, when, and what it costs."]],
    pricesTitle: "Prices",
    prices: [["A first talk", "Half an hour, no strings", "Free"], ["A small project", "", "from €400"], ["Ongoing help", "Every month", "from €150"]],
    faq: [["How do we start?", "Send a message with what you're trying to do. We'll suggest a time to talk."], ["What does it cost?", "It depends on the job. You'll have a price before you decide anything."]],
  },
];

/** For when it's none of those. Says nothing that could be wrong. */
const ANYTHING: Subject = {
  id: "anything",
  match: /$^/g,
  theme: {},
  heads: ["Hello, and welcome", "Glad you found us", "Here's what we're about"],
  subs: ["Have a look around, and get in touch if you like what you see{where}.", "Everything you need to know, on one page."],
  button: "Get in touch",
  about: ["This is the place to find out who we are and what we do.\n\nHave a look around. If you have a question, send a message: a real person reads every one."],
  cardsTitle: "Good to know",
  cards: [["👋", "Friendly", "Real people, happy to help."], ["✨", "Done with care", "The small things matter to us."], ["💬", "Easy to reach", "One message is all it takes."]],
  pricesTitle: "Prices",
  prices: [["The usual", "What most people come for", "€12"], ["The big one", "", "€20"], ["The works", "Everything, with extras", "€35"]],
  faq: [["How do I get in touch?", "Send a message with the form on this page."], ["Can I ask you something first?", "Please do. No question is too small."]],
};

export type Brief = {
  subject: Subject;
  /** What it's called, if they said. */
  name: string;
  /** " in Bristol", ready to go on the end of a sentence. */
  where: string;
  /** Whole sentences they wrote themselves, which beat anything made up here. */
  said: string[];
};

/** For `n`, wherever words get written. */
export const anyNumber = () => Math.floor(Math.random() * 1000);

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const pick = <T,>(list: T[], n: number): T => list[Math.abs(Math.floor(n)) % list.length];

function subjectOf(text: string): Subject {
  let best = ANYTHING;
  let most = 0;
  for (const subject of SUBJECTS) {
    const hits = text.match(subject.match)?.length ?? 0;
    if (hits > most) [best, most] = [subject, hits];
  }
  return best;
}

const LEAD =
  /^(?:(?:please|hey|hi|hello|blocky|can you|could you|i want|i need|i'd like|we need|we want|make|build|create|write|design|give|do|me|us|to)[\s,]+)*(?:(?:a|an|the|my|our|some)\s+)?(?:[\w-]+\s+){0,2}?(?:web ?sites?|web ?pages?|sites?|pages?|homepage)\s+(?:for|about|of)\s+/i;

/** Read a description the way a person would skim it. */
export function readBrief(text: string): Brief {
  const plain = richToText(text).replace(/\s+/g, " ").trim();
  const called = plain.match(
    /\b(?:called|named)\s+["“']?(.+?)["”']?(?=\s+(?:in|where|that|which|we|and we|with)\s|[,.;:!?—–]|\s-\s|$)/i
  )?.[1];
  const where = plain.match(/\b(?:in|near)\s+([A-Z][\p{L}'-]+(?:\s[A-Z][\p{L}'-]+)*)/u)?.[1];
  const [first, ...rest] = plain.split(/\s*[—–;.!?]\s+|\s+-\s+|,\s+(?=(?:we|i|our|it|open)\b)/i);
  const what = (first ?? "")
    .replace(LEAD, "")
    .replace(/^(?:a|an|the|my|our)\s+/i, "")
    .replace(/[,\s]+(?:called|named|in|near|where|that|which|who|with)\s.*$/i, "")
    .trim();
  const said = rest
    .map((s) => s.trim().replace(/[.!?]+$/, ""))
    .filter((s) => /^(?:we|we're|i|i'm|our|my|it|it's|open|you|every|come|there)\b/i.test(s) && s.length > 12)
    .map((s) => `${capital(s.replace(/\bi\b/g, "I"))}.`);
  // "my band, The Lamps"
  const after = first?.match(/,\s+((?:\p{Lu}[\p{L}\d'&-]*\s?)+)$/u)?.[1];
  // An accountant called Bright Books isn't a bookshop. The name only counts if nothing else says.
  const subject = subjectOf(called ? plain.replace(called, "") : plain);
  const fits = what.length > 1 && what.length <= 40;
  return {
    subject: subject === ANYTHING ? subjectOf(plain) : subject,
    name: (called ?? after ?? (fits ? what.replace(/(^|\s)\p{Ll}/gu, (c) => c.toUpperCase()) : "")).slice(0, 60),
    where: where ? ` in ${where}` : "",
    said,
  };
}

/** What a site that's already here seems to be about. */
export function briefOf(site: Site): Brief {
  const words = [site.title, ...site.pages.flatMap((p) => p.blocks.map((b) => JSON.stringify(b.props)))];
  return { subject: subjectOf(words.join(" ")), name: site.title, where: "", said: [] };
}

const block = (type: BlockType, props: BlockProps): Block => {
  const fresh = newBlock(type);
  return { ...fresh, props: { ...fresh.props, ...props } };
};

const HOURS = [
  { name: "Monday to Friday", detail: "", price: "9:00 – 17:00" },
  { name: "Saturday", detail: "", price: "10:00 – 16:00" },
  { name: "Sunday", detail: "", price: "Closed" },
];

/** The words for one block. `n` picks between versions, so asking again gives another. */
export function writeProps(type: BlockType, brief: Brief, n: number): BlockProps {
  const s = brief.subject;
  const fill = (text: string) => sanitizeRich(text.replace("{where}", brief.where));
  switch (type) {
    case "hero":
      return { heading: fill(pick(s.heads, n)), subheading: fill(pick(s.subs, n)), buttonText: s.button };
    case "heading":
      return { text: brief.name ? sanitizeRich(`About ${brief.name}`) : "About us" };
    case "text":
      return { text: sanitizeRich([brief.said.join(" "), pick(s.about, n)].filter(Boolean).join("\n\n")) };
    case "features":
      return { title: s.cardsTitle, items: s.cards.map(([icon, title, body]) => ({ icon, title, body })) };
    case "prices":
      return { title: s.pricesTitle, items: s.prices.map(([name, detail, price]) => ({ name, detail, price })) };
    case "faq":
      return { title: "Questions people ask", items: s.faq.map(([question, body]) => ({ question, body })) };
    case "button":
      return { text: s.button };
    case "footer":
      return { text: `© ${new Date().getFullYear()} ${brief.name || "My Site"}` };
    default:
      return {};
  }
}

export const writeBlock = (type: BlockType, brief: Brief, n: number) =>
  block(type, writeProps(type, brief, n));

/** Sections people ask for by what they're about rather than which block they are. */
const TOPICS: { match: RegExp; name: string; note?: string; write: (brief: Brief, n: number) => Block[] }[] = [
  {
    match: /^(?:(?:the |our )?(?:opening |business )?(?:hours|times)|when (?:we're|we are) open)$/,
    name: "your opening hours",
    note: "The times are examples, so put yours in.",
    write: () => [block("prices", { title: "Opening hours", items: HOURS })],
  },
  {
    match: /^(?:how to (?:get (?:here|there)|find us)|directions|location|where (?:we|to find us).*|finding us)$/,
    name: "a part on how to find you",
    note: "Swap in your address.",
    write: () => [
      block("heading", { text: "How to find us" }),
      block("text", {
        text: "Put your street address here, the way you'd write it on an envelope.\n\nThen say how to get there: the nearest stop or station, where to park, and what to look for when you're close. If you get lost, send us a message.",
      }),
    ],
  },
  {
    match: /^(?:about(?: us| me)?|who we are|our story|us|me)$/,
    name: "a part about you",
    write: (brief, n) => [writeBlock("heading", brief, n), writeBlock("text", brief, n)],
  },
  {
    match: /^(?:(?:the |our |my )?(?:team|staff|people)|meet the team)$/,
    name: "a team section",
    note: "Put the real names in.",
    write: () => [
      block("features", {
        title: "Meet the team",
        align: "center",
        items: [
          { icon: "🙂", title: "First name", body: "What they do, and one thing worth knowing about them." },
          { icon: "😄", title: "Second name", body: "What they do, and what they're like to work with." },
          { icon: "😎", title: "Third name", body: "What they do when nobody's asking them questions." },
        ],
      }),
    ],
  },
  {
    // The words have to come from real people, so these are gaps to fill.
    match: /^(?:(?:customer |client )?(?:reviews?|testimonials?|quotes?)|what (?:people|customers) say)$/,
    name: "a place for reviews",
    note: "I left the quotes for you to fill in, because made-up reviews would be a fib.",
    write: () => [
      block("features", {
        title: "What people say",
        cardStyle: "outline",
        items: [1, 2, 3].map(() => ({ icon: "💬", title: "Their name", body: "Paste something a real customer told you." })),
      }),
    ],
  },
];

export function writeTopic(topic: string, brief: Brief, n: number) {
  const found = TOPICS.find((t) => t.match.test(topic.trim().toLowerCase()));
  return found ? { name: found.name, note: found.note, blocks: found.write(brief, n) } : null;
}

/** Which sorts of site have a price list worth showing without being asked. */
const PRICED = new Set(["bakery", "restaurant", "cafe", "bar", "beauty", "fitness", "pets", "event"]);

/** Behind a block, by its name on the shelf. */
const behind = (photo: string, shade = 45): BlockProps => ({ back: "photo", backPhoto: fromShelf(photo)?.src ?? "", backShade: shade });

/** "A page for our club" is one page. "A website for a hotel" is a few. */
export const onePage = (description: string) =>
  /\b(?:one|single)[- ]page\b/i.test(description) || (/\b(?:web ?)?page\b/i.test(description) && !/\b(?:web ?)?sites?\b|\bpages\b/i.test(description));

/**
 * A whole site from one description.
 *
 * It used to be the same eight blocks down one white page, whatever it was for. Now each
 * sort has its own colours and pictures, and there are three ways of arranging them.
 */
export function writeSite(description: string, n: number, single = onePage(description)): Site {
  const brief = readBrief(description);
  const { subject } = brief;
  const title = brief.name || "My New Site";
  const design = designFor(subject.id, description);
  const way = Math.abs(Math.floor(n)) % 3;
  const priced = PRICED.has(subject.id);
  const second = priced ? (design.prices ?? "Prices") : "Good to know";

  const hero = { ...writeProps("hero", brief, n), ...(design.heads && { heading: pick(design.heads, n) }) };
  const opening = block("hero", {
    ...hero,
    height: "screen",
    align: way === 1 ? "center" : "left",
    buttonSize: "large",
    // "See the menu" goes to the menu. "Book a table" goes to the form.
    buttonLink: priced && /^(?:see|come and look)/i.test(subject.button) ? "#second" : "#contact",
    ...(way === 2 ? { back: "accent", height: "tall" } : behind(design.front, 50)),
  });
  const words = String(writeProps("text", brief, n).text);
  const about = block("split", {
    ...fromShelf(design.beside[0]),
    heading: design.beside[1],
    text: words,
    edge: "yes",
    side: way === 1 ? "right" : "left",
    share: way === 2 ? 50 : 55,
    back: way === 0 ? "accent" : "swap",
  });
  const cards = writeProps("features", brief, n);
  const statements = block("features", {
    ...cards,
    ...(way === 1
      ? { back: "soft", cardStyle: "plain" }
      : { title: "", cardStyle: "plain", columns: "3", back: way === 0 ? "swap" : "none", items: (cards.items as BlockProps[]).map((card) => ({ ...card, icon: "" })) }),
  });
  const pictures = design.wall.pictures;
  const wall = pictures.length
    ? [
        ...(design.wall.title ? [block("heading", { text: design.wall.title })] : []),
        block("gallery", {
          columns: String(pictures.length),
          shape: "tall",
          gap: 0,
          edge: "yes",
          captions: "over",
          items: pictures.map(([photo, name, line]) => ({ ...fromShelf(photo), caption: `<strong>${name}</strong>${line && `<br>${line}`}` })),
        }),
      ]
    : [];
  // The front picture has to be somewhere, so with colour at the top it opens the page below it.
  const picture = way === 2 ? [block("image", { ...fromShelf(design.front), shape: "wide", rounded: "no", width: 100 })] : [];
  const middle = way === 0 ? [statements, about, ...wall] : way === 1 ? [about, ...wall, statements] : [...picture, statements, ...wall, about];

  const prices = priced ? [writeBlock("prices", brief, n)] : [];
  const faq = writeBlock("faq", brief, n);
  const form = block("form", { heading: design.end[1], text: "Send a message and we'll get back to you.", back: single ? "none" : "swap" });
  const footer = writeBlock("footer", brief, n);
  const theme = { ...DEFAULT_THEME, ...subject.theme, maxWidth: 1100, spacing: 40, ...design.theme };
  const home = (blocks: Block[]): Page => ({ id: newId("page"), name: "Home", slug: "home", blocks });

  if (single) {
    return finished({ title, theme, nav: true, pages: [home([opening, ...middle, ...prices, { ...faq, props: { ...faq.props, back: "soft" } }, form, footer])] });
  }

  const end = block("hero", { heading: design.end[1], subheading: "", height: "tall", align: "left", buttonText: /^see/i.test(subject.button) ? "Get in touch" : subject.button, buttonSize: "large", buttonLink: "#contact", ...behind(design.end[0], 40) });
  const pages = [home([opening, ...middle, end, footer])];
  const top = block("hero", { heading: priced ? subject.pricesTitle : "Questions people ask", subheading: "", buttonText: "", height: "tall", align: "left", ...behind(design.second) });
  // The big words above already say what it's a list of.
  pages.push(newPage(second, pages, [top, ...prices.map((b) => ({ ...b, props: { ...b.props, title: "" } })), { ...faq, props: { ...faq.props, back: priced ? "soft" : "none", title: priced ? faq.props.title : "" } }]));
  pages.push(newPage("Contact", pages, [form]));
  if (opening.props.buttonLink === "#second") opening.props.buttonLink = `#${pages[1].slug}`;
  return finished({ title, theme, nav: true, pages });
}
