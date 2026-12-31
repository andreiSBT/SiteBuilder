/**
 * Pictures somebody has looked at.
 *
 * A site gets most of its character from its pictures, and neither Blocky nor Claude
 * can see one. A picture searched for and used unseen is a gamble: the first result for
 * "wedding flowers" was an empty marquee. So when one of them builds a site, it chooses from
 * these by name. Every one was looked at, does what its name says, and is free to use:
 * numbers are photos on picsum.photos, the rest are CC0 on Wikimedia Commons.
 *
 * Nobody's face is the point of any of them. CC0 is the photographer's say, not theirs.
 */
type Shelved = readonly [from: number | string, alt: string];

const SHELVES: Record<string, Record<string, Shelved>> = {
  "bread and cake": {
    "bread-rack": ["2/26/Loaves_of_Bread_%28Unsplash%29.jpg", "Loaves of bread on a dark wooden rack"],
    "warm-loaf": ["c/c4/Fresh_Bread_and_Butter_%28Unsplash%29.jpg", "A loaf of bread on a cloth, just out of the oven"],
    "bread-in-hands": ["2/2c/Man_holding_bread_%28Unsplash%29.jpg", "Two hands holding a round loaf"],
    "bread-stall": ["a/a2/Bread_at_a_Bakery_%28Unsplash%29.jpg", "Bread and pastries laid out in a bakery"],
    croissants: ["d/dc/Alisa_Anton_2016-03-12_%28Unsplash%29.jpg", "Torn croissants on a dark plate"],
    "ring-cake": ["5/54/Coffee_cake_%28Unsplash%29.jpg", "A chocolate ring cake covered in nuts"],
    "party-cake": ["c/c3/Colorful_Cake_%28Unsplash%29.jpg", "A cut cake with coloured layers and sprinkles"],
  },
  "coffee": {
    "latte-pour": ["9/90/Close-up_of_Woman_Holding_Coffee_Cup_at_Cafe_%2828217840617%29.jpg", "Milk being poured into a cup of coffee"],
    latte: ["1/18/Cappuccinos_and_cake_%28Unsplash%29.jpg", "A cup of coffee on a wooden table"],
    "coffee-beans": [766, "Dark roasted coffee beans"],
    "coffee-and-cake": ["4/4d/Coffee_and_coffee_cake_%28Unsplash%29.jpg", "Coffee and a slice of cake"],
    "cafe-room": ["3/3c/Chatting_in_a_coffee_shop_%28Unsplash%29.jpg", "People at the tables of a busy café with tall windows"],
  },
  "food and drink": {
    "restaurant-room": ["6/69/Menu-restaurant-vintage-table_%2824243347971%29.jpg", "Tables laid in a dark, cosy restaurant"],
    pizza: ["2/21/Summer_Pizza_-_The_Oven_2025-07-24.jpg", "A pizza with basil and mozzarella"],
    "oven-fire": ["3/36/Brick-oven-thumbnail.jpg", "Fire in a stone oven"],
    "garden-plate": ["2/21/Raindrop_Cake_%28Unsplash%29.jpg", "A small dish on a blue and white plate, among herbs"],
    "sunny-table": ["c/c3/Dinner_at_a_bistro_%28Unsplash%29.jpg", "A table laid in a sunny garden"],
    grapes: [674, "Hands holding black grapes"],
    "kitchen-board": [490, "Spices, a pan and a board on a dark table"],
    vegetables: [292, "Vegetables on a chopping board"],
    strawberries: [1080, "Boxes of strawberries"],
    cocktail: ["3/39/Alcohol-bar-party-cocktail_%2824218389642%29.jpg", "A cocktail with mint on a bar"],
    "bar-drinks": ["1/15/Brennender_Cocktail_im_Friedrichs_in_T%C3%BCbingen.jpg", "Two cocktails on a bar at night"],
    "gin-lime": ["b/ba/Alcohol-bar-party-cocktail-1_%2823698684204%29.jpg", "A cold drink with lime"],
    lamps: ["2/2a/Warm_light_in_the_dining_room_%28Unsplash%29.jpg", "Lamps glowing in a dark room"],
  },
  "hair, beauty, calm": {
    "salon-chairs": ["0/03/1960_Friseursalon%2C_Auto_%26_Uhrenwelt_Schramberg_museum_bild_2.JPG", "Green chairs in an old-fashioned salon"],
    barbershop: ["9/96/Barber_shop%2C_Quebec_city%2C_Canada.jpg", "An empty barbershop with a chequered floor"],
    haircut: ["b/be/Head_shaved_by_barber_%28Unsplash%29.jpg", "A barber cutting hair with clippers"],
    "barber-pole": ["9/9d/Baber%27s_pole_up_close_%28Unsplash%29.jpg", "A barber's pole on a green wall"],
    braid: ["8/81/Braided_Hair_%28Unsplash%29.jpg", "Hair in a loose plait"],
    lagoon: ["1/14/Blue-lagoon-spa-spring_%28Unsplash%29.jpg", "Steam rising off a pale blue lagoon"],
    blossom: ["2/2e/Focus-blossom-shot_%28Unsplash%29.jpg", "White blossom in soft light"],
    "water-ripple": ["d/de/Monochrome_water_ripple_%28Unsplash%29.jpg", "A ripple on still, dark water"],
    "lemon-water": ["6/68/Lemon_water_%28Unsplash%29.jpg", "Slices of lemon in clear water"],
  },
  "sport": {
    dumbbells: ["e/e5/Pair_of_8kg_dumbbells_%28Unsplash%29.jpg", "Old dumbbells on a concrete floor"],
    "beach-yoga": ["7/78/Oceanside_yoga_%28Unsplash%29.jpg", "Someone doing a yoga headstand on a beach"],
    "yoga-class": ["6/68/Dickinson_Law_Yoga_Offering.jpg", "A yoga class on a wooden floor"],
    runner: ["0/0d/Running_on_a_roof_%28Unsplash%29.jpg", "Someone running across an empty rooftop"],
    trainers: ["a/a1/Womens_pink_running_shoes_%28Unsplash%29.jpg", "A bright running shoe in front of a painted wall"],
    lockers: ["f/f7/The_box_room_at_the_gym_Repeat_Fitness.jpg", "A row of old lockers"],
    football: ["7/7f/Adidas_soccer_ball_on_a_grass_pitch_%28Unsplash%29.jpg", "A football on the grass"],
    rugby: ["e/e7/Moscow_Rugby_team_%28Unsplash%29.jpg", "Two rugby teams in a scrum"],
    baseball: ["6/64/San_Francisco_Giants_game_%28Unsplash%29.jpg", "A baseball ground under floodlights"],
  },
  "animals": {
    "running-dog": ["b/b9/Cute_puppy_running_%28Unsplash%29.jpg", "A curly dog running along a path"],
    "happy-dog": ["3/35/Portrait_of_a_labrador_retriever.jpg", "A brown dog looking up"],
    "beach-dogs": ["5/56/Running_%28173983295%29.jpeg", "Two dogs running on a beach"],
    "dog-nose": ["2/2f/Boxer_%28dog%29_In_Iran%2C_Mostafa_Meraji_01.jpg", "A dog's nose, very close"],
    "sleeping-cat": ["b/bb/Cat_napping_by_the_window_%28Unsplash%29.jpg", "A cat asleep on a window ledge"],
    "pug-blanket": [1062, "A pug wrapped in a blanket"],
  },
  "weddings": {
    "wedding-aisle": ["0/0c/Aisle_for_a_Wedding_%28Unsplash%29.jpg", "Flowers along the aisle at an outdoor wedding"],
    "wedding-tables": ["5/52/Wedding_reception_tables_and_benches_%28Unsplash%29.jpg", "Long tables under strings of lights in a barn"],
    "wedding-shoes": ["8/87/Wedding_shoes_%28Unsplash%29.jpg", "The shoes of two people about to dance"],
    "wedding-toast": ["0/0d/Cheers_%28Unsplash%29.jpg", "A couple holding glasses of champagne"],
    rings: ["d/db/Wedding_rings_%28Unsplash%29.jpg", "Two gold rings on an open book"],
    bouquet: ["5/55/Bridal_bouquet_%28Unsplash%29.jpg", "A bouquet of pink and white flowers"],
    fireworks: [828, "A firework against a dark blue sky"],
  },
  "making and mending": {
    wrenches: ["0/00/Tools_in_order_%28Unsplash%29.jpg", "Old spanners hanging in a row"],
    "old-tools": ["a/a5/Toolkit_and_tools_%28Unsplash%29.jpg", "Well-used tools laid out on a table"],
    toolbox: ["e/e0/Workshop_Tools_%28Unsplash%29.jpg", "An open toolbox"],
    workshop: ["7/7c/Woodworking_workshop_%28Unsplash%29.jpg", "A wooden workshop full of tools"],
    "measuring-wood": ["4/45/Craft_Workshop_%28Unsplash%29.jpg", "Someone measuring a plank of wood"],
    drill: ["d/d6/The_Workshop_%28Unsplash%29.jpg", "Hands working at a drill"],
    "garage-car": ["c/c1/Car_Restoration_Workshop_%28Unsplash%29.jpg", "Someone working on an old car in a garage"],
    pottery: ["b/b5/Making_pottery_%28Unsplash%29.jpg", "Hands shaping clay on a wheel"],
    pots: ["c/ca/Handmade_Terracotta_Ceramics_%28Unsplash%29.jpg", "Rows of clay pots"],
    knitting: ["2/2d/My_home%2C_Amsterdam%2C_Netherland_%28Unsplash%29.jpg", "Wool, needles and a colourful blanket"],
  },
  "robots and electronics": {
    robot: ["9/90/Alex_Knight_2017-01-30_%28Unsplash%29.jpg", "A small white robot with big eyes"],
    drone: ["a/a8/Drone_%28Unsplash%29.jpg", "A drone hovering in a workshop"],
    "circuit-board": ["7/71/Revox_B215_-_IO_board_-_as-is_-_head_amp_section.jpg", "A circuit board full of parts"],
    "blue-circuit": ["9/98/Bottom_view_of_an_Orange_Pi_One_single-board_computer.jpg", "A small blue computer board on red"],
    rocket: ["3/38/Launch_of_Falcon_9_carrying_ORBCOMM_OG2-M1_%2816581736047%29.jpg", "A rocket taking off"],
  },
  "books and learning": {
    "pencil-notebook": ["6/64/Pencil_shavings_on_a_notebook_%28Unsplash%29.jpg", "A sharpened pencil on a notebook"],
    writing: ["c/ca/Taking_notes_with_a_pencil_%28Unsplash%29.jpg", "Someone writing in a notebook"],
    "old-books": ["0/06/Leather_bound_books_%28Unsplash%29.jpg", "A pile of old books"],
    bookshop: ["d/d9/Heaps_of_books_%28Unsplash%29.jpg", "Books piled up to the ceiling of a shop"],
    "picture-books": ["c/ca/Children%27s_books_%28Unsplash%29.jpg", "A row of children's books"],
    "open-book": [24, "An open book"],
  },
  "shops": {
    "market-fruit": ["5/55/Green_shop_%28Unsplash%29.jpg", "A market stall piled with fruit"],
    tulips: ["7/78/Tulip-bouquet-vienna_%28Unsplash%29.jpg", "Tulips of every colour"],
    "flower-table": ["a/a8/Table_at_the_florist%27s_%28Unsplash%29.jpg", "Flowers, ribbon and scissors on a white table"],
    candles: ["3/37/DIY_Candles_%28Unsplash%29.jpg", "Scented candles in brown jars"],
    records: ["0/07/Shopping_for_Gems_%28Unsplash%29.jpg", "Someone looking through records"],
    "clothes-shop": ["8/87/Boutique_Details_%28Unsplash%29.jpg", "A cactus on the counter of a clothes shop"],
  },
  "work and city": {
    "white-desk": ["2/23/Desktop_with_laptop_and_calculator_%28Unsplash%29.jpg", "A laptop on a white desk in sunlight"],
    "dark-desk": ["9/99/Desktop_after_work_%28Unsplash%29.jpg", "A laptop on a dark desk with a white chair"],
    "glass-building": ["d/db/Glass_building_corner_%28Unsplash%29.jpg", "A glass building against a blue sky"],
    towers: [1031, "A tower seen from the ground"],
    "city-dusk": [1067, "A city at dusk"],
    "city-street": [322, "A narrow old street"],
    bridge: [84, "A bridge lit up at night"],
  },
  "music and art": {
    crowd: [452, "A crowd with their hands up at a concert"],
    "stage-lights": [158, "Stage lights over a crowd"],
    "dark-guitar": ["7/71/Bass_player_in_black_and_white_%28Unsplash%29.jpg", "A guitarist in the dark"],
    "mixing-desk": ["c/cf/AVID_VENUE_SC48_%282015-02-21_by_SuKd%29_pixabay_-_662755.jpg", "A mixing desk"],
    microphone: ["3/36/Microphone_in_Saarbr%C3%BCcken_%28Unsplash%29.jpg", "A studio microphone"],
    piano: [1082, "Hands on a piano"],
    camera: [250, "An old camera"],
    "camera-hands": [454, "Someone holding a camera"],
    "framed-prints": [834, "Framed prints on a wall"],
    "old-photos": [998, "Old photographs and letters"],
  },
  "home and garden": {
    "living-room": ["e/ea/Living_room_%28Unsplash%29.jpg", "A bright living room with a blue sofa"],
    sofa: ["d/df/At_Home_%28Unsplash%29.jpg", "A sofa under a picture"],
    "brick-room": ["c/c3/Budapest_Apartment_%28Unsplash%29.jpg", "A living room with a brick wall"],
    leaves: ["6/69/Botanical_Garden%2C_Gen%C3%A8ve%2C_Switzerland_%28Unsplash%29.jpg", "Dark green leaves with white veins"],
    palm: ["3/30/Botanical_Garden%2C_Gen%C3%A8ve%2C_Switzerland_%28Unsplash_pplrkHgsl_0%29.jpg", "Sunlight through a palm leaf"],
    herbs: ["6/61/Gardening_Supplies_%28Unsplash%29.jpg", "Herbs being potted on a wooden table"],
    carrots: ["4/45/Urban_gardening_vegetable_harvest_crop_%2843644666751%29.jpg", "Carrots just out of the ground"],
  },
  "places and nature": {
    jetty: [434, "A jetty on a green mountain lake"],
    canoe: [1011, "Someone in a red jacket paddling a canoe across a bright blue lake"],
    "wooden-pier": [1051, "A wooden pier reaching into a calm lake"],
    "lake-evening": [128, "Evening light on reeds beside a lake"],
    "misty-pines": [634, "Mist lifting off a pine forest"],
    "sunny-forest": [1037, "The sun coming up over a forest"],
    "green-hills": [1018, "Green hills in the mist"],
    "snow-camp": [1036, "Tents below snowy mountains"],
    fjord: [1015, "A river between high cliffs"],
    waterfall: [1039, "A waterfall in a green valley"],
    beach: [640, "Waves on a sandy beach"],
    wave: [846, "The inside of a breaking wave"],
    lighthouse: [870, "A lighthouse in evening light"],
    desert: [184, "Sand dunes at dusk"],
    bonfire: [548, "Someone sitting by a tall bonfire at night"],
    "northern-lights": [724, "Northern lights over snowy pines"],
    "quiet-cabin": [1008, "Someone asleep on a sofa under a window in a quiet room"],
    road: [314, "A long straight road through the desert"],
    farm: [206, "A field and a farm at sunrise"],
  },
};

const ALL = new Map(Object.values(SHELVES).flatMap((shelf) => Object.entries(shelf)));

const PICSUM = "https://picsum.photos/id/";
const COMMONS = "https://thumb.wikimedia.org/wikipedia/commons/thumb/";

/** A picture by its name, wide enough to fill a screen. Null if there isn't one. */
export function fromShelf(name: unknown): { src: string; alt: string } | null {
  const found = ALL.get(String(name ?? "").trim().toLowerCase().replace(/[\s_]+/g, "-"));
  if (!found) return null;
  const [from, alt] = found;
  // Commons only makes a few widths, and this is one of them. "a/ab/" comes before the file's name.
  return { src: typeof from === "number" ? `${PICSUM}${from}/1800/1200` : `${COMMONS}${from}/1280px-${from.slice(5)}`, alt };
}

/** What a picture is called here, if it's one of these. */
export function shelfName(src: unknown): string | undefined {
  const url = String(src ?? "");
  const id = url.startsWith(PICSUM) ? Number.parseInt(url.slice(PICSUM.length), 10) : NaN;
  if (!id && !url.startsWith(COMMONS)) return undefined;
  for (const [name, [from]] of ALL) {
    if (from === id || (typeof from === "string" && url.startsWith(`${COMMONS}${from}/`))) return name;
  }
  return undefined;
}

/** All of the names, for Claude to choose from. */
export const SHELF_LIST = Object.entries(SHELVES).map(([kind, shelf]) => `${kind}: ${Object.keys(shelf).join(" ")}`).join("; ");
