import type { Theme } from "./types";

/**
 * How Blocky dresses each sort of site: colours, a heading font, and pictures by
 * their names in `shelf.ts`. The words are in `blockyWrites.ts`.
 *
 * The captions follow the same rule as the rest of what Blocky writes: nothing
 * that could turn out not to be true of whoever's site it is.
 */
export type Design = {
  theme: Partial<Theme>;
  /** Headlines, where the ones for this sort of site in general would be wrong. */
  heads?: string[];
  /** Behind the opening. */
  front: string;
  /** Beside the words about them, and a heading for those. */
  beside: [photo: string, heading: string];
  /** At the top of the second page. */
  second: string;
  wall: { title: string; pictures: [photo: string, name: string, words: string][] };
  /** Behind the last thing on the first page, and what it says. */
  end: [photo: string, heading: string];
  /** What the page with the prices on it is called. */
  prices?: string;
};

const DESIGNS: Record<string, Design> = {
  bakery: {
    theme: { bg: "#f6ead8", text: "#2a1a10", muted: "#6f5845", accent: "#a8431a", headingFont: "fraunces", radius: 0 },
    front: "bread-rack",
    beside: ["bread-in-hands", "Made by hand, every loaf"],
    second: "bread-stall",
    wall: { title: "Out of the oven", pictures: [["warm-loaf", "Bread", "Best with butter, before it cools."], ["croissants", "Pastries", "Crumbs are part of it."], ["ring-cake", "Cakes", "For a birthday, or for no reason."]] },
    end: ["party-cake", "Tell us about the cake"],
    prices: "What we bake",
  },
  restaurant: {
    theme: { bg: "#f1ebdd", text: "#1d1813", muted: "#655a4c", accent: "#99391b", headingFont: "playfair", radius: 0 },
    front: "restaurant-room",
    beside: ["garden-plate", "Cooked properly, served simply"],
    second: "kitchen-board",
    wall: { title: "Where it starts", pictures: [["vegetables", "Fresh", "What's good right now."], ["grapes", "In season", "Then on to the next thing."], ["oven-fire", "Hot", "Straight from the fire to you."]] },
    end: ["sunny-table", "We'll set you a place"],
    prices: "Menu",
  },
  cafe: {
    theme: { bg: "#ecdfce", text: "#26180f", muted: "#6b5442", accent: "#7d3f1c", font: "dmsans", headingFont: "fraunces", radius: 0 },
    front: "latte-pour",
    beside: ["cafe-room", "Sit down for a while"],
    second: "latte",
    wall: { title: "On the counter", pictures: [["coffee-beans", "Beans", "Ground when you order."], ["latte", "Coffee", "However you take it."], ["coffee-and-cake", "Cake", "It would be rude not to."]] },
    end: ["coffee-beans", "See you at the counter"],
    prices: "Menu",
  },
  bar: {
    theme: { bg: "#15100e", text: "#f7ecdf", muted: "#b5a596", accent: "#b84f17", headingFont: "bebas", radius: 0 },
    front: "bar-drinks",
    beside: ["cocktail", "What are you having?"],
    second: "lamps",
    wall: { title: "How the night goes", pictures: [["gin-lime", "First", "Something cold."], ["cocktail", "Then", "Something with a name."], ["crowd", "Later", "Something loud."]] },
    end: ["lamps", "We'll keep you a corner"],
    prices: "Drinks",
  },
  beauty: {
    theme: { bg: "#f8ebe6", text: "#33202a", muted: "#79606a", accent: "#a13f63", font: "dmsans", headingFont: "playfair", radius: 0 },
    front: "blossom",
    beside: ["braid", "Listening comes first"],
    second: "lemon-water",
    wall: { title: "Time for yourself", pictures: [["lemon-water", "Fresh", "A drink while you wait."], ["bouquet", "Soft", "Colours that suit you."], ["water-ripple", "Quiet", "No small talk unless you like it."]] },
    end: ["lagoon", "Sit back, we've got this"],
    prices: "Prices",
  },
  barber: {
    theme: { bg: "#e9e5d9", text: "#12201f", muted: "#566462", accent: "#0e5f5a", headingFont: "bebas", radius: 0 },
    heads: ["Sharp, and no fuss", "Sit down, look up", "Good hair, good chat"],
    front: "haircut",
    beside: ["barber-pole", "Take a seat"],
    second: "barbershop",
    wall: { title: "", pictures: [] },
    end: ["barbershop", "The chair's free. Nearly."],
    prices: "Prices",
  },
  fitness: {
    theme: { bg: "#ecefe8", text: "#111a17", muted: "#55625c", accent: "#bf2e1b", headingFont: "bebas", radius: 0 },
    front: "runner",
    beside: ["dumbbells", "Heavy things, light mood"],
    second: "lockers",
    wall: { title: "What it takes", pictures: [["trainers", "Shoes", "Any pair that fits."], ["dumbbells", "Weight", "Start with the small ones."], ["lockers", "Showing up", "That's most of it."]] },
    end: ["trainers", "Your first one's the hardest"],
    prices: "Prices",
  },
  yoga: {
    theme: { bg: "#e4eeea", text: "#14302e", muted: "#4f6a67", accent: "#1c6b66", font: "dmsans", headingFont: "fraunces", radius: 0 },
    heads: ["Breathe out", "Slow down on purpose", "An hour with nothing to do"],
    front: "beach-yoga",
    beside: ["yoga-class", "Room to breathe"],
    second: "water-ripple",
    wall: { title: "Slowly does it", pictures: [["water-ripple", "Arrive", "Leave the day at the door."], ["leaves", "Breathe", "You already know how."], ["blossom", "Rest", "The best bit is lying down."]] },
    end: ["lagoon", "Come and try a class"],
    prices: "Prices",
  },
  pets: {
    theme: { bg: "#ebf1df", text: "#1c2a19", muted: "#586853", accent: "#b5481a", font: "jost", radius: 20 },
    front: "beach-dogs",
    beside: ["happy-dog", "They get a say in it"],
    second: "running-dog",
    wall: { title: "All sorts welcome", pictures: [["dog-nose", "The curious", "Nose first, always."], ["sleeping-cat", "The sleepy", "Do not disturb."], ["pug-blanket", "The dramatic", "Having a day."]] },
    end: ["running-dog", "Tell us about yours"],
    prices: "Prices",
  },
  photo: {
    theme: { bg: "#efede7", text: "#171717", muted: "#66625b", accent: "#8a3b12", headingFont: "playfair", radius: 0 },
    front: "camera-hands",
    beside: ["camera", "Made slowly, on purpose"],
    second: "framed-prints",
    wall: { title: "Recent work", pictures: [["green-hills", "Away", ""], ["city-street", "Close by", ""], ["lake-evening", "Late", ""], ["misty-pines", "Early", ""]] },
    end: ["old-photos", "Have something in mind?"],
  },
  music: {
    theme: { bg: "#0f0f15", text: "#f6f2f8", muted: "#a9a3b5", accent: "#c21a56", headingFont: "bebas", radius: 0 },
    front: "crowd",
    beside: ["dark-guitar", "Better in the room"],
    second: "stage-lights",
    wall: { title: "From quiet to loud", pictures: [["microphone", "Write it", "Usually at night."], ["mixing-desk", "Record it", "Then again, properly."], ["stage-lights", "Play it", "This is the bit we do it for."]] },
    end: ["stage-lights", "Want us at yours?"],
  },
  event: {
    theme: { bg: "#faeee6", text: "#33252a", muted: "#7a6468", accent: "#98434e", font: "lora", headingFont: "playfair", radius: 0 },
    front: "wedding-tables",
    beside: ["wedding-shoes", "Wear shoes you can dance in"],
    second: "wedding-aisle",
    wall: { title: "How it goes", pictures: [["wedding-aisle", "First", "Find a seat, and a tissue."], ["wedding-toast", "Then", "Raise a glass."], ["fireworks", "After", "Stay as late as you like."]] },
    end: ["bouquet", "Say you'll be there"],
    prices: "The day",
  },
  party: {
    theme: { bg: "#fdeedb", text: "#2a1b33", muted: "#6d5a78", accent: "#a62a6b", headingFont: "fraunces", radius: 20 },
    front: "fireworks",
    beside: ["party-cake", "There will be cake"],
    second: "stage-lights",
    wall: { title: "How it goes", pictures: [["gin-lime", "First", "Find a drink."], ["party-cake", "Then", "Find the cake."], ["crowd", "After", "Find the dance floor."]] },
    end: ["stage-lights", "Say you'll be there"],
    prices: "The plan",
  },
  repair: {
    theme: { bg: "#e9e6de", text: "#191e21", muted: "#5b6163", accent: "#b0440d", headingFont: "familjen", radius: 0 },
    front: "old-tools",
    beside: ["measuring-wood", "Measured twice"],
    second: "wrenches",
    wall: { title: "How we work", pictures: [["toolbox", "Come prepared", "The right tool, already with us."], ["drill", "Take care", "Quick, but never rushed."], ["workshop", "Tidy up", "As we found it, or better."]] },
    end: ["toolbox", "What needs fixing?"],
    prices: "Prices",
  },
  garden: {
    theme: { bg: "#e6eedb", text: "#15261a", muted: "#51654f", accent: "#2f6a2c", headingFont: "fraunces", radius: 0 },
    heads: ["Gardens worth sitting in", "Something always in flower", "The outside room"],
    front: "leaves",
    beside: ["herbs", "Hands in the soil"],
    second: "palm",
    wall: { title: "Through the year", pictures: [["blossom", "Spring", "Everything at once."], ["palm", "Summer", "Shade, and somewhere to sit."], ["carrots", "Autumn", "Digging up the good part."]] },
    end: ["palm", "Show us your garden"],
    prices: "Prices",
  },
  teaching: {
    theme: { bg: "#f2eddc", text: "#1f2242", muted: "#5d5f7c", accent: "#3a3eb0", font: "dmsans", headingFont: "fraunces", radius: 0 },
    front: "old-books",
    beside: ["writing", "One step at a time"],
    second: "pencil-notebook",
    wall: { title: "How it goes", pictures: [["open-book", "Start", "With what you already know."], ["pencil-notebook", "Try", "Mistakes are the useful part."], ["rocket", "Go", "Further than you thought."]] },
    end: ["picture-books", "Book a first lesson"],
    prices: "Lessons",
  },
  club: {
    theme: { bg: "#e9eee3", text: "#10231a", muted: "#4f6358", accent: "#146339", headingFont: "bebas", radius: 0 },
    front: "rugby",
    beside: ["football", "Everybody plays"],
    second: "lockers",
    wall: { title: "A usual week", pictures: [["lockers", "Turn up", "On time, more or less."], ["trainers", "Warm up", "It's cold for ten minutes."], ["football", "Play", "Nobody remembers the score."]] },
    end: ["baseball", "Come along once"],
  },
  /** A club for the things in the title, or a reading one, isn't a football team. */
  gathering: {
    theme: { bg: "#efeade", text: "#20252b", muted: "#5f6468", accent: "#a63d21", headingFont: "fraunces", radius: 0 },
    front: "sunny-table",
    beside: ["latte", "There's a chair for you"],
    second: "lamps",
    wall: { title: "What it's like", pictures: [["latte", "Meet", "Somebody puts the kettle on."], ["sunny-table", "Talk", "About that, and everything else."], ["bonfire", "Stay", "Longer than you meant to."]] },
    end: ["bonfire", "Come along once"],
  },
  makers: {
    theme: { bg: "#e8ebef", text: "#101722", muted: "#525c69", accent: "#c4301b", font: "dmsans", headingFont: "space", radius: 0 },
    front: "circuit-board",
    beside: ["robot", "They don't build themselves"],
    second: "drone",
    wall: { title: "From parts to working", pictures: [["blue-circuit", "Plan it", "On paper, then on a screen."], ["toolbox", "Build it", "Then take it apart again."], ["rocket", "Run it", "Stand back a bit."]] },
    end: ["drone", "Come and build something"],
  },
  stay: {
    theme: { bg: "#e4eeea", text: "#0b2f36", muted: "#44626a", accent: "#b2371a", font: "familjen", radius: 0 },
    front: "jetty",
    beside: ["quiet-cabin", "Nowhere you have to be"],
    second: "wooden-pier",
    wall: { title: "What there is to do", pictures: [["misty-pines", "Walk", "Straight from the door."], ["canoe", "Explore", "Ask us where we'd go."], ["bonfire", "Sit", "Also a perfectly good plan."]] },
    end: ["lake-evening", "Ask for your dates"],
    prices: "Prices",
  },
  shop: {
    theme: { bg: "#f3eae1", text: "#291d2c", muted: "#6d5d6c", accent: "#8a2b52", headingFont: "playfair", radius: 0 },
    front: "candles",
    beside: ["clothes-shop", "Chosen, not just stocked"],
    second: "flower-table",
    wall: { title: "Have a rummage", pictures: [["pots", "For the shelf", "It'll find a place."], ["knitting", "For the cold", "Made to be worn out."], ["records", "For yourself", "You've been good."]] },
    end: ["flower-table", "Looking for something?"],
  },
  flowers: {
    theme: { bg: "#f7ece6", text: "#2b1f2b", muted: "#735f6d", accent: "#a02b54", headingFont: "playfair", radius: 0 },
    heads: ["Say it with these", "Flowers, tied by hand", "For every sort of day"],
    front: "tulips",
    beside: ["flower-table", "Tied by hand"],
    second: "blossom",
    wall: { title: "For every sort of day", pictures: [["bouquet", "The big day", "Tell us the colours."], ["tulips", "Any Tuesday", "No reason needed."], ["blossom", "Saying sorry", "It helps."]] },
    end: ["bouquet", "Who are they for?"],
  },
  books: {
    theme: { bg: "#f0e8d8", text: "#2a1c14", muted: "#6b594a", accent: "#8c3a1b", font: "lora", headingFont: "playfair", radius: 0 },
    heads: ["Get lost in here", "Your next book is waiting", "Shelves to the ceiling"],
    front: "bookshop",
    beside: ["old-books", "Stay as long as you like"],
    second: "open-book",
    wall: { title: "Something for everybody", pictures: [["picture-books", "Small readers", "Sticky hands forgiven."], ["old-books", "Old friends", "Read before, and better for it."], ["open-book", "The next one", "We have a few ideas."]] },
    end: ["old-books", "Looking for a book?"],
  },
  tech: {
    theme: { bg: "#e9eef4", text: "#0e1b2d", muted: "#4f5f73", accent: "#1c50bd", font: "dmsans", headingFont: "space", radius: 0 },
    front: "glass-building",
    beside: ["dark-desk", "Plain words, clear plan"],
    second: "white-desk",
    wall: { title: "How it goes", pictures: [["white-desk", "Listen", "To all of it, first."], ["bridge", "Plan", "How to get across."], ["city-dusk", "Deliver", "And stay in touch after."]] },
    end: ["city-dusk", "What are you trying to do?"],
  },
  anything: {
    theme: { bg: "#ece9e0", text: "#1b2327", muted: "#586266", accent: "#1f5f64", headingFont: "familjen", radius: 0 },
    front: "green-hills",
    beside: ["wooden-pier", "A little about this"],
    second: "sunny-forest",
    wall: { title: "", pictures: [] },
    end: ["lake-evening", "Say hello"],
  },
};

/** When a sort of site comes in two sorts, and the pictures for one would be wrong for the other. */
const NEARER: [of: string, words: RegExp, use: string][] = [
  ["beauty", /\b(barber\w*|men'?s hair)\b/i, "barber"],
  ["fitness", /\b(yoga|pilates|meditat\w+|stretch\w*)\b/i, "yoga"],
  ["repair", /\b(garden\w*|landscap\w+|lawns?|trees?)\b/i, "garden"],
  ["club", /\b(robot\w*|maker\w*|coding|electronics?|engineer\w*|science|drones?)\b/i, "makers"],
  ["club", /\b(football|rugby|soccer|sports?|hockey|netball|basketball|athletics)\b/i, "club"],
  ["club", /./, "gathering"],
  ["event", /\b(weddings?|marry\w*|married)\b/i, "event"],
  ["event", /./, "party"],
  ["shop", /\b(flowers?|florist)\b/i, "flowers"],
  ["shop", /\b(book ?shops?|books?)\b/i, "books"],
];

/** How to dress a site, from what sort it is and what they said about it. */
export function designFor(subject: string, said: string): Design {
  const nearer = NEARER.find(([of, words]) => of === subject && words.test(said));
  return DESIGNS[nearer?.[2] ?? subject] ?? DESIGNS.anything;
}
