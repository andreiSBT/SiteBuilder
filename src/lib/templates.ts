import { BLOCKS, DEFAULT_THEME } from "./blocks";
import { newId, slugify } from "./site";
import type { Block, BlockProps, BlockType, Page, Site, Theme } from "./types";

/** Build a block, starting from its defaults and overriding what we care about. */
function b(type: BlockType, props: BlockProps = {}): Block {
  return {
    id: `${type}-${Math.random().toString(36).slice(2, 9)}`,
    type,
    props: { ...BLOCKS[type].defaults(), ...props },
  };
}

function theme(overrides: Partial<Theme>): Theme {
  return { ...DEFAULT_THEME, ...overrides };
}

/** A page, with its slug derived from its name. */
function page(name: string, blocks: Block[]): Page {
  return { id: newId("page"), name, slug: slugify(name), blocks };
}

/**
 * A stock photo, always the same one: a picture picked at random sooner or later
 * puts a wolf on a restaurant's front page.
 */
const photo = (id: number, width = 1200, height = 800) =>
  `https://picsum.photos/id/${id}/${width}/${height}`;

const photos = (...list: [id: number, alt: string][]) =>
  list.map(([id, alt]) => ({ src: photo(id, 800, 800), alt }));

export type Template = {
  id: string;
  name: string;
  tagline: string;
  build: () => Site;
};

export const TEMPLATES: Template[] = [
  {
    id: "blank",
    name: "Blank",
    tagline: "Start from nothing and build it your way.",
    build: () => ({
      title: "My New Site",
      theme: theme({}),
      nav: true,
      pages: [page("Home", [])],
    }),
  },

  {
    id: "restaurant",
    name: "Restaurant",
    tagline: "The food, the menu, and how to book a table.",
    build: () => ({
      title: "Olive & Thyme",
      icon: "\u{1FAD2}",
      theme: theme({
        accent: "#b4532a",
        bg: "#fbf6ee",
        text: "#2b2018",
        muted: "#7a6a5c",
        headingFont: "palatino",
        maxWidth: 860,
        radius: 4,
        spacing: 32,
      }),
      nav: true,
      pages: [
        page("Home", [
          b("hero", {
            heading: "Slow food, small room",
            subheading: "Eight tables, one open fire, and a menu that changes when the market does.",
            buttonText: "Book a table",
            buttonLink: "#book",
            style: "plain",
          }),
          b("image", {
            src: photo(292, 1600, 900),
            alt: "Vegetables and peppercorns on a wooden board",
            shape: "wide",
          }),
          b("text", {
            text: "We cook what's good this week. Vegetables come from two farms up the road, bread is baked here every morning, and nothing on the plate is there just to look nice.",
            align: "center",
            size: 19,
          }),
          b("gallery", {
            items: photos(
              [835, "Fresh biscuits with lemon"],
              [674, "Hands holding black grapes"],
              [999, "A dessert on a dark table"]
            ),
          }),
          b("features", {
            title: "When we're open",
            cardStyle: "plain",
            align: "center",
            items: [
              { icon: "", title: "Lunch", body: "Wednesday to Sunday\n12 to 3" },
              { icon: "", title: "Dinner", body: "Tuesday to Saturday\n6 to 10:30" },
              { icon: "", title: "Find us", body: "14 Mill Lane, by the old bridge" },
            ],
          }),
          b("footer", {
            text: "Olive & Thyme \u00B7 14 Mill Lane",
            links: [{ label: "Instagram", href: "https://instagram.com" }],
          }),
        ]),
        page("Menu", [
          b("heading", { text: "This week's menu", align: "center" }),
          b("prices", {
            title: "To start",
            items: [
              { name: "Fire-roasted peppers", detail: "Goat's curd, oregano, toasted seeds", price: "\u20AC9" },
              { name: "White bean soup", detail: "Sage oil and yesterday's bread", price: "\u20AC8" },
              { name: "Bread and olives", detail: "Baked this morning", price: "\u20AC5" },
            ],
          }),
          b("prices", {
            title: "Mains",
            items: [
              { name: "Lamb shoulder", detail: "Cooked for seven hours, with flat beans", price: "\u20AC24" },
              { name: "Whole sea bream", detail: "Fennel, lemon, brown butter", price: "\u20AC22" },
              { name: "Aubergine and lentils", detail: "Tahini and pomegranate (vegan)", price: "\u20AC17" },
            ],
          }),
          b("prices", {
            title: "After",
            items: [
              { name: "Honey cake", detail: "Thyme ice cream", price: "\u20AC8" },
              { name: "Three cheeses", detail: "With quince", price: "\u20AC11" },
            ],
          }),
          b("text", {
            text: "Tell us about allergies when you book and we'll cook around them.",
            align: "center",
          }),
        ]),
        page("Book", [
          b("form", {
            heading: "Book a table",
            text: "Tell us the day, the time and how many of you. We'll write back to confirm.",
            phone: "yes",
            messageLabel: "Day, time and number of people",
            buttonText: "Ask for a table",
            thanks: "Thank you. We'll write back to confirm your table.",
          }),
          b("faq", {
            title: "Before you come",
            items: [
              { question: "Can I just turn up?", body: "Yes. We keep two tables free every night." },
              { question: "Are children welcome?", body: "Very. There are high chairs, and smaller plates of anything." },
              { question: "Do you take big groups?", body: "Up to twelve. Write to us first so we can move the tables." },
            ],
          }),
        ]),
      ],
    }),
  },

  {
    id: "stay",
    name: "Place to stay",
    tagline: "Rooms or cabins, how to get there, and how to ask.",
    build: () => ({
      title: "Far Shore",
      icon: "\u{1F6F6}",
      theme: theme({
        accent: "#b2371a",
        bg: "#e4eeea",
        text: "#0b2f36",
        muted: "#44626a",
        font: "familjen",
        maxWidth: 1100,
        radius: 0,
        spacing: 40,
      }),
      nav: true,
      pages: [
        page("Home", [
          b("hero", {
            heading: "Nobody drives to Far Shore",
            subheading: "Three cabins across the water, with no road in. The boat takes twenty-five minutes, and by the time it lands you\u2019ve stopped checking your phone.",
            size: 128,
            height: "screen",
            align: "left",
            buttonText: "See the cabins",
            buttonLink: "#cabins",
            buttonSize: "large",
            back: "photo",
            backPhoto: photo(434, 2000, 1333),
            backShade: 50,
            backPlace: "bottom",
          }),
          b("features", {
            title: "",
            columns: "3",
            cardStyle: "plain",
            gap: 48,
            back: "swap",
            items: [
              { icon: "", title: '<span style="font-size:44px">25 minutes</span>', body: "By boat from Vell landing, twice a day, all year." },
              { icon: "", title: '<span style="font-size:44px">3 cabins</span>', body: "Far enough apart that you\u2019ll see the others\u2019 smoke, not the others." },
              { icon: "", title: '<span style="font-size:44px">0 roads</span>', body: "A path round the shore, a hill behind, and a canoe each." },
            ],
          }),
          b("split", {
            src: photo(1011, 1600, 1200),
            alt: "Someone in a red jacket paddling a canoe across a bright blue lake",
            heading: "The canoe comes with the cabin",
            text: "So do the firewood, the lamps and the good knives. Bring food, or have a basket left on your step each morning. Bring a jumper whatever the month.",
            share: 60,
            edge: "yes",
            back: "accent",
          }),
          b("heading", { text: "What the year does here", size: 60 }),
          b("gallery", {
            columns: "4",
            shape: "tall",
            gap: 0,
            edge: "yes",
            captions: "over",
            items: [
              [634, "Mist lifting off a pine forest", "Spring", "Mist until ten, then the clearest water of the year."],
              [128, "Evening light on reeds beside a lake", "Summer", "Swimming before breakfast. Light until eleven."],
              [548, "Someone sitting by a tall bonfire at night", "Autumn", "Fires on the shingle, and the hill turning copper."],
              [724, "Northern lights over snowy pines", "Winter", "Snow to the waterline. On clear nights, the lights."],
            ].map(([id, alt, name, words]) => ({
              src: photo(Number(id), 900, 1200),
              alt,
              caption: `<strong><span style="font-size:32px">${name}</span></strong><br>${words}`,
            })),
          }),
          b("hero", {
            heading: "We\u2019ll keep you a seat",
            subheading: "",
            size: 96,
            height: "tall",
            align: "left",
            buttonText: "Ask for your dates",
            buttonLink: "#book",
            buttonSize: "large",
            back: "photo",
            backPhoto: photo(1051, 2000, 1333),
            backShade: 40,
          }),
          b("footer", { text: "Far Shore \u00B7 Boats leave from Vell landing", back: "swap", links: [{ label: "Getting here", href: "#getting-here" }] }),
        ]),
        page("Cabins", [
          b("split", {
            src: photo(1008, 1600, 1200),
            alt: "Someone asleep on a sofa under a window in a quiet room",
            heading: "Three cabins, one lake",
            text: "Each has a stove, a proper kitchen, hot water and its own canoe. Two nights at least.",
            buttonText: "Ask for your dates",
            buttonLink: "#book",
            edge: "yes",
            back: "swap",
          }),
          b("prices", {
            title: "A night in each",
            items: [
              { name: "The Jetty", detail: "Sleeps two. Closest to the water: you can swim from the step", price: "\u20AC140" },
              { name: "The Pines", detail: "Sleeps four. In the trees, with a long table and a bath", price: "\u20AC190" },
              { name: "The Ridge", detail: "Sleeps six. Up the hill, with the whole lake in the window", price: "\u20AC260" },
            ],
          }),
          b("split", {
            src: photo(999, 1600, 1200),
            alt: "A pear cake on a dark table with bowls of nuts and leaves",
            heading: "Left on your step",
            text: "<p>A breakfast basket, \u20AC14 each: bread, eggs, butter, fruit and coffee.</p><p>Supper to heat up, \u20AC32 each: one pot, one pudding.</p>",
            side: "right",
            edge: "yes",
            back: "own",
            backColor: "#10161f",
          }),
        ]),
        page("Getting here", [
          b("hero", {
            heading: "Leave the car at Vell",
            subheading: "Parking at the landing is free. We carry the bags, you find a seat.",
            size: 96,
            height: "tall",
            align: "left",
            buttonText: "",
            back: "photo",
            backPhoto: photo(1051, 2000, 1333),
          }),
          b("prices", {
            title: "Boats, every day of the year",
            items: [
              { name: "Vell to Far Shore", detail: "Twenty-five minutes, included in your stay", price: "11:00 and 16:00" },
              { name: "Far Shore to Vell", detail: "Be on the jetty five minutes before", price: "10:00 and 15:00" },
            ],
          }),
          b("faq", {
            title: "Before you pack",
            back: "soft",
            items: [
              { question: "What if we miss the last boat?", body: "Ring us from the landing. If the water\u2019s calm we\u2019ll come back for you." },
              { question: "Is there a signal?", body: "One bar, at the end of the jetty. There\u2019s wifi in each cabin, and a switch to turn it off." },
              { question: "Can we bring the dog?", body: "Yes, in The Pines and The Ridge. There\u2019s no charge." },
            ],
          }),
        ]),
        page("Book", [
          b("form", {
            heading: "Ask for your dates",
            text: "Tell us when, how many of you, and which cabin if you know. We\u2019ll write back within a day.",
            phone: "yes",
            messageLabel: "Dates, people, and cabin",
            back: "swap",
          }),
        ]),
      ],
    }),
  },

  {
    id: "portfolio",
    name: "Portfolio",
    tagline: "Pictures first, for a photographer or an artist.",
    build: () => ({
      title: "Robin Vale",
      icon: "\u{1F4F7}",
      theme: theme({
        accent: "#c06a35",
        bg: "#141414",
        text: "#f3f0ea",
        muted: "#a09a90",
        font: "futura",
        maxWidth: 1040,
        radius: 0,
        spacing: 24,
      }),
      nav: true,
      pages: [
        page("Work", [
          b("hero", {
            heading: "Robin Vale",
            subheading: "Photographs of quiet places and the people passing through them.",
            buttonText: "",
            style: "plain",
            align: "left",
          }),
          b("image", {
            src: photo(1011, 1600, 900),
            alt: "Someone paddling a canoe across a still blue lake",
            shape: "wide",
            rounded: "no",
          }),
          b("gallery", {
            columns: "3",
            shape: "tall",
            gap: 8,
            items: photos(
              [177, "A hiker in a mountain pass at sunrise"],
              [883, "A man looking out over a lake"],
              [447, "A figure at the edge of the water"],
              [564, "Red canyon walls"],
              [903, "A person under the Milky Way"],
              [1018, "Green hills in the mist"]
            ),
          }),
          b("button", { text: "Work with me", link: "#contact", variant: "outline", align: "center" }),
        ]),
        page("About", [
          b("heading", { text: "Hello, I'm Robin" }),
          b("image", {
            src: photo(823, 1200, 800),
            alt: "Robin in a red hat, taking a photo",
            shape: "photo",
            rounded: "no",
          }),
          b("text", {
            text: "I've been taking pictures for eleven years, mostly outdoors and mostly on foot. I like early starts, bad weather and places with no signal.\n\nMy work has been in magazines, on book covers, and on one very large wall.",
          }),
          b("features", {
            title: "What I do",
            cardStyle: "outline",
            items: [
              { icon: "", title: "Commissions", body: "Travel, landscape and portraits, anywhere a train goes." },
              { icon: "", title: "Prints", body: "Signed, numbered, and posted flat." },
              { icon: "", title: "Workshops", body: "Small groups, two days, muddy boots." },
            ],
          }),
        ]),
        page("Contact", [
          b("form", {
            heading: "Work with me",
            text: "Say what you have in mind and roughly when.",
            messageLabel: "Your idea",
          }),
          b("footer", {
            text: "\u00A9 Robin Vale. Please ask before using a picture.",
            links: [{ label: "Instagram", href: "https://instagram.com" }],
          }),
        ]),
      ],
    }),
  },

  {
    id: "business",
    name: "Local business",
    tagline: "What you do, what it costs, how to get hold of you.",
    build: () => ({
      title: "Fern Street Cycles",
      icon: "\u{1F6B2}",
      theme: theme({
        accent: "#0f766e",
        bg: "#ffffff",
        text: "#10201f",
        muted: "#5b6b69",
        font: "rounded",
        maxWidth: 900,
        radius: 16,
      }),
      nav: true,
      pages: [
        page("Home", [
          b("hero", {
            heading: "Your bike, working again by tomorrow",
            subheading: "Repairs and servicing on Fern Street since 2009. Most jobs are done the next day.",
            buttonText: "Book a repair",
            buttonLink: "#contact",
            buttonShape: "pill",
            align: "left",
          }),
          b("features", {
            title: "What we do",
            cardStyle: "shadow",
            items: [
              { icon: "\u{1F527}", title: "Repairs", body: "Punctures, brakes, gears and the noise you can't find." },
              { icon: "\u2728", title: "Servicing", body: "Stripped, cleaned, tuned and tested on the road." },
              { icon: "\u{1F6B2}", title: "Second-hand bikes", body: "Rebuilt here, with a year's guarantee." },
            ],
          }),
          b("image", {
            src: photo(76, 1600, 900),
            alt: "A green bicycle against a wooden workshop",
            shape: "banner",
          }),
          b("prices", {
            title: "Prices",
            items: [
              { name: "Puncture", detail: "While you wait", price: "\u20AC12" },
              { name: "Basic service", detail: "Brakes, gears, tyres and a safety check", price: "\u20AC45" },
              { name: "Full service", detail: "Everything apart, cleaned and put back", price: "\u20AC110" },
            ],
          }),
          b("faq", {
            title: "Good to know",
            items: [
              { question: "Do I need to book?", body: "Not for a puncture. For anything else it saves you a wait." },
              { question: "What if it costs more than you said?", body: "We ring you before doing anything that wasn't agreed." },
              { question: "Do you fix electric bikes?", body: "Yes, all the mechanical parts. Batteries go back to the maker." },
            ],
          }),
          b("footer", {
            text: "Fern Street Cycles \u00B7 27 Fern Street",
            links: [{ label: "Email", href: "mailto:hello@fernstreet.example" }],
          }),
        ]),
        page("Contact", [
          b("form", {
            heading: "Book a repair",
            text: "Tell us what's wrong and when you could drop it off.",
            phone: "yes",
            messageLabel: "What's wrong with it?",
          }),
          b("features", {
            title: "",
            cardStyle: "outline",
            items: [
              { icon: "", title: "Open", body: "Monday to Friday, 8 to 6. Saturday, 9 to 2." },
              { icon: "", title: "Find us", body: "27 Fern Street, next to the bakery." },
            ],
          }),
        ]),
      ],
    }),
  },

  {
    id: "landing",
    name: "App or product",
    tagline: "One page that explains it and gets people to try it.",
    build: () => ({
      title: "Tidemark",
      icon: "\u{1F30A}",
      theme: theme({
        accent: "#5b3df5",
        text: "#14112b",
        muted: "#6a6785",
        maxWidth: 960,
        radius: 18,
        spacing: 36,
      }),
      nav: false,
      pages: [
        page("Home", [
          b("hero", {
            heading: "Know where the day went",
            subheading: "Tidemark keeps quiet track of your time and shows you one honest page every evening.",
            buttonText: "Try it free",
            buttonLink: "#",
            buttonSize: "large",
            buttonShape: "pill",
            style: "gradient",
            height: "tall",
          }),
          b("features", {
            title: "Three things, done well",
            cardStyle: "plain",
            items: [
              { icon: "\u23F1\uFE0F", title: "No timers", body: "Nothing to start, stop or forget. It works out what you were doing." },
              { icon: "\u{1F319}", title: "One page a day", body: "It arrives in the evening and takes a minute to read." },
              { icon: "\u{1F512}", title: "Stays with you", body: "Everything is kept on your computer. We never see it." },
            ],
          }),
          b("image", {
            src: photo(201, 1600, 1000),
            alt: "A laptop and glasses on a wooden desk",
            caption: "Put a picture of your product here.",
            shape: "wide",
          }),
          b("prices", {
            title: "Simple prices",
            items: [
              { name: "Free", detail: "One computer, the last seven days", price: "\u20AC0" },
              { name: "Plus", detail: "All your computers, everything you've ever done", price: "\u20AC4 a month" },
              { name: "Team", detail: "For up to ten people, without the spying", price: "\u20AC25 a month" },
            ],
          }),
          b("faq", {
            items: [
              { question: "Can my boss see it?", body: "No. Even on the Team plan, people choose what they share." },
              { question: "How do I cancel?", body: "One button in the settings. You keep everything you've recorded." },
            ],
          }),
          b("button", { text: "Try it free", link: "#", size: "large", shape: "pill", align: "center" }),
          b("footer", {
            text: "\u00A9 Tidemark",
            links: [
              { label: "Privacy", href: "#" },
              { label: "Email us", href: "mailto:hello@tidemark.example" },
            ],
          }),
        ]),
      ],
    }),
  },

  {
    id: "event",
    name: "Event",
    tagline: "A concert, a festival, a club night.",
    build: () => ({
      title: "Night Market",
      icon: "\u{1F3B6}",
      theme: theme({
        accent: "#e0442a",
        bg: "#15101f",
        text: "#fff6ee",
        muted: "#b3a7c2",
        headingFont: "impact",
        maxWidth: 880,
        radius: 10,
      }),
      nav: true,
      pages: [
        page("Home", [
          b("hero", {
            heading: "Night Market",
            subheading: "Friday 16 April \u00B7 7pm till late \u00B7 The Old Tram Depot",
            buttonText: "Save me a place",
            buttonLink: "#come",
            buttonSize: "large",
            style: "gradient",
            height: "tall",
          }),
          b("text", {
            text: "Three bands, twenty food stalls and one very long table. Bring people you like, or come and find some.",
            align: "center",
            size: 20,
          }),
          b("image", {
            src: photo(452, 1600, 900),
            alt: "A crowd with their hands up in front of a stage",
            shape: "wide",
          }),
          b("prices", {
            title: "Who's on when",
            items: [
              { name: "Doors and food", detail: "Come hungry", price: "7:00" },
              { name: "The Paper Lanterns", detail: "Folk, but louder", price: "8:00" },
              { name: "Marigold", detail: "Bring your dancing shoes", price: "9:30" },
              { name: "DJ Low Tide", detail: "Until they make us stop", price: "11:00" },
            ],
          }),
        ]),
        page("Come", [
          b("form", {
            heading: "Save me a place",
            text: "It's free, but the depot only holds 400.",
            messageLabel: "How many of you, and anything we should know",
            buttonText: "I'm coming",
            thanks: "You're on the list. See you there!",
          }),
          b("faq", {
            title: "Getting there",
            items: [
              { question: "Where is it?", body: "The Old Tram Depot, behind the station. Follow the lights." },
              { question: "Can I park?", body: "Not really. The last train is at 00:40 and there's room for bikes." },
              { question: "What if it rains?", body: "There's a roof. It leaks a bit in one corner." },
            ],
          }),
          b("footer", {
            text: "Night Market",
            links: [{ label: "Email the organisers", href: "mailto:hello@nightmarket.example" }],
          }),
        ]),
      ],
    }),
  },

  {
    id: "wedding",
    name: "Wedding",
    tagline: "The date, the plan, and a way to say yes.",
    build: () => ({
      title: "Alex & Sam",
      icon: "\u{1F48D}",
      theme: theme({
        accent: "#8a5a6a",
        bg: "#fdf9f7",
        text: "#3a2c31",
        muted: "#8d7a80",
        font: "garamond",
        headingFont: "garamond",
        maxWidth: 700,
        radius: 2,
        spacing: 34,
        lineHeight: 170,
      }),
      nav: true,
      pages: [
        page("Home", [
          b("hero", {
            heading: "Alex & Sam",
            subheading: "are getting married on Saturday 12 June",
            buttonText: "Tell us you're coming",
            buttonLink: "#reply",
            buttonVariant: "outline",
            style: "plain",
          }),
          b("image", {
            src: photo(106, 1400, 900),
            alt: "Pink blossom against a blue sky",
            shape: "photo",
            rounded: "no",
          }),
          b("text", {
            text: "We met in a queue, argued about whose turn it was, and never really stopped talking. We'd love you to be there for the next part.",
            align: "center",
            size: 21,
          }),
          b("spacer", { height: 24, line: "short" }),
          b("prices", {
            title: "The day",
            items: [
              { name: "Ceremony", detail: "Under the big oak, or the barn if it's wet", price: "2:00" },
              { name: "Drinks on the lawn", detail: "And far too many photographs", price: "3:00" },
              { name: "Dinner", detail: "Long tables, short speeches", price: "5:30" },
              { name: "Dancing", detail: "Until the neighbours complain", price: "8:00" },
            ],
          }),
        ]),
        page("Details", [
          b("heading", { text: "Good to know", align: "center" }),
          b("faq", {
            title: "",
            items: [
              { question: "Where is it?", body: "Hazel Farm, twenty minutes from town. There's a bus from the station at 1:15." },
              { question: "Where can we stay?", body: "The Swan and the Mill House are both close by, and both know about us." },
              { question: "What should I wear?", body: "Whatever makes you feel good. Some of it is on grass, so think about your shoes." },
              { question: "What about presents?", body: "Just come. If you really want to, there'll be a box for our honeymoon." },
            ],
          }),
        ]),
        page("Reply", [
          b("form", {
            heading: "Will you be there?",
            text: "Please tell us by 1 May.",
            messageLabel: "Who's coming, and what you can't eat",
            buttonText: "Send our reply",
            privacy: "Only the two of us will read this.",
            thanks: "Thank you! We can't wait to see you.",
          }),
        ]),
      ],
    }),
  },

  {
    id: "practice",
    name: "Formal",
    tagline: "A firm, a practice, a professional body.",
    build: () => ({
      title: "Whitcombe & Hale",
      theme: theme({
        accent: "#1e3a5f",
        bg: "#fcfbf8",
        text: "#17191c",
        muted: "#5b6471",
        font: "garamond",
        maxWidth: 720,
        radius: 2,
      }),
      nav: true,
      pages: [
        page("Home", [
          b("hero", {
            heading: "Whitcombe & Hale",
            subheading: "Solicitors \u00B7 Established 1928 \u00B7 Lincoln\u2019s Inn Fields, London",
            buttonText: "Request a consultation",
            buttonLink: "#contact",
            style: "plain",
            align: "center",
          }),
          b("text", {
            text: "We advise private clients, trustees and closely held companies on matters that are rarely straightforward and seldom urgent in the way they first appear.\n\nMost of our work comes by recommendation. We take a small number of instructions and give each of them the attention it requires.",
            align: "left",
          }),
          b("features", {
            title: "Areas of practice",
            items: [
              { icon: "", title: "Private client", body: "Wills, trusts, estates and the administration that follows." },
              { icon: "", title: "Corporate", body: "Shareholder agreements, succession, and the sale of family businesses." },
              { icon: "", title: "Property", body: "Freehold and leasehold transactions, landed estates, and disputes arising from them." },
            ],
          }),
          b("button", { text: "The firm", link: "#the-firm", variant: "outline", align: "center" }),
        ]),

        page("The firm", [
          b("heading", { text: "The firm", align: "left" }),
          b("text", {
            text: "Whitcombe & Hale was founded in 1928 and has occupied the same building since 1954. There are eleven of us: four partners, five associates, and two who keep the rest of us in order.\n\nWe are regulated by the Solicitors Regulation Authority. Our terms of business are provided in writing before any work begins, and our fees are agreed in advance.",
            align: "left",
          }),
          b("heading", { text: "How we work", align: "left" }),
          b("text", {
            text: "One partner takes responsibility for each matter and remains responsible for it throughout. Correspondence is answered within two working days. Where a matter falls outside our competence, we will say so and recommend someone better placed to help.",
            align: "left",
          }),
        ]),

        page("Contact", [
          b("heading", { text: "Contact", align: "left" }),
          b("text", {
            text: "New enquiries are welcome by letter, telephone or email. Please do not send confidential material until we have confirmed that we are able to act.",
            align: "left",
          }),
          b("text", {
            text: "12 Lincoln\u2019s Inn Fields\nLondon WC2A 3BP\n\nTelephone 020 7946 0318\nenquiries@whitcombehale.example",
            align: "left",
          }),
          b("button", {
            text: "Email the firm",
            link: "mailto:enquiries@whitcombehale.example",
            variant: "solid",
            align: "left",
          }),
          b("footer", {
            text: "Whitcombe & Hale LLP is authorised and regulated by the Solicitors Regulation Authority.",
            links: [
              { label: "Terms of business", href: "#" },
              { label: "Privacy notice", href: "#" },
            ],
          }),
        ]),
      ],
    }),
  },

  {
    id: "article",
    name: "Article",
    tagline: "An essay, a story, a post worth reading slowly.",
    build: () => ({
      title: "The Long Way Home",
      icon: "\u270D\uFE0F",
      theme: theme({
        accent: "#9a3412",
        bg: "#fffdf8",
        text: "#211c17",
        muted: "#81766b",
        font: "serif",
        maxWidth: 680,
        radius: 4,
        lineHeight: 175,
      }),
      nav: false,
      pages: [
        page("Home", [
          b("heading", { text: "The Long Way Home", size: 46 }),
          b("text", { text: "What I learned from walking to work for a year \u00B7 4 minute read", size: 15 }),
          b("image", {
            src: photo(480, 1400, 800),
            alt: "A path through a field at dusk",
            caption: "The path behind the station, in March.",
            shape: "wide",
            rounded: "no",
          }),
          b("text", {
            text: "The bus takes eleven minutes. Walking takes fifty. For most of my life that was the end of the argument.\n\nThen the bus was cancelled, on a morning when I had nowhere to be until ten, and I went on foot because it was that or stand there. I saw a heron. I have been walking ever since.",
            size: 19,
          }),
          b("heading", { text: "Nothing happens, slowly" }),
          b("text", {
            text: "People ask what I listen to. For the first month it was podcasts, and then one day the battery died, and I found that fifty minutes is just long enough to finish a thought.\n\nMost of them weren't very good thoughts. But they were finished, which was new.",
            size: 19,
          }),
          b("spacer", { height: 16, line: "dots" }),
          b("heading", { text: "What I'd tell you" }),
          b("text", {
            text: "Buy better shoes than you think you need. Leave before you're ready. And if you see the heron, stop: the meeting will still be there.",
            size: 19,
          }),
          b("footer", {
            text: "Thanks for reading.",
            links: [{ label: "Write to me", href: "mailto:hello@example.com" }],
          }),
        ]),
      ],
    }),
  },
];
