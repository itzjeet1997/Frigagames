"""Original curated word packs & prompts for all four Friga Games."""

from typing import Dict, List

# ---------------- INK RUSH (Drawing & Guessing) ----------------
WORD_PACKS: Dict[str, Dict[str, object]] = {
    "classic": {
        "label": "Everyday Mix",
        "emoji": "🎨",
        "words": [
            "lighthouse", "skateboard", "astronaut", "campfire", "pineapple",
            "umbrella", "waterfall", "backpack", "telescope", "volcano",
            "windmill", "treehouse", "submarine", "rollercoaster", "cactus",
            "hourglass", "parachute", "binoculars", "snowman", "compass",
            "hammock", "helicopter", "rainbow", "pyramid", "sailboat",
            "microphone", "typewriter", "escalator", "chandelier", "flamingo",
            "boomerang", "igloo", "trampoline", "suitcase", "scarecrow",
            "flashlight", "balloon", "anchor", "bicycle", "glasses",
            "toothbrush", "headphones", "lantern", "bridge", "island",
            "crown", "camera", "rocket", "magnet", "guitar",
        ],
    },
    "food": {
        "label": "Food & Cravings",
        "emoji": "🍕",
        "words": [
            "pizza", "taco", "sushi", "croissant", "pancakes",
            "avocado", "ice cream", "popcorn", "donut", "hamburger",
            "spaghetti", "cupcake", "watermelon", "milkshake", "pretzel",
            "ramen", "dumpling", "samosa", "biryani", "chai",
            "mango", "cheese", "hotdog", "sandwich", "chocolate",
            "waffle", "french fries", "bubble tea", "cookie", "lasagna",
            "butter chicken", "gulab jamun", "pomegranate", "coconut", "noodles",
        ],
    },
    "animals": {
        "label": "Wild Critters",
        "emoji": "🦊",
        "words": [
            "penguin", "octopus", "giraffe", "chameleon", "hedgehog",
            "kangaroo", "peacock", "dolphin", "panda", "elephant",
            "crocodile", "butterfly", "seahorse", "squirrel", "platypus",
            "jellyfish", "owl", "cheetah", "sloth", "gorilla",
            "lobster", "rhinoceros", "whale", "raccoon", "meerkat",
            "bat", "scorpion", "koala", "llama", "otter",
        ],
    },
    "pop_culture": {
        "label": "Cinema & Legends",
        "emoji": "🎬",
        "words": [
            "superhero", "wizard", "pirate", "zombie", "detective",
            "time machine", "laser sword", "ghost", "vampire", "ninja",
            "spaceship", "treasure map", "haunted house", "red carpet", "popstar",
            "robot", "mermaid", "dragon", "alien", "karaoke",
            "magic carpet", "villain", "clown", "cowboy", "samurai",
            "genie", "unicorn", "monster truck", "trophy", "movie theater",
        ],
    },
    "tech_gaming": {
        "label": "Tech & Gadgets",
        "emoji": "🕹️",
        "words": [
            "controller", "laptop", "smartphone", "wifi router", "battery",
            "headset", "keyboard", "drone", "arcade", "joystick",
            "power bank", "smartwatch", "charging cable", "webcam", "chessboard",
            "dice", "pixel", "emoji", "server", "satellite",
            "selfie", "microphone", "podcast", "rocket launch", "robot arm",
        ],
    },
    "actions": {
        "label": "Funny Moments",
        "emoji": "😂",
        "words": [
            "sleepwalking", "brainfreeze", "photobomb", "moonwalk", "juggling",
            "snoring", "sneeze", "yawning", "surfboard", "high five",
            "tightrope", "tickle", "pillow fight", "arm wrestling", "skydiving",
            "ice skating", "fishing", "gardening", "cooking", "bowling",
            "breakdance", "thumbs up", "mic drop", "facepalm", "spilling coffee",
            "missing the bus", "late night snack", "alarm clock", "sunburn", "stubbing toe",
        ],
    },
}

# ---------------- THAT'S ODD (5 Categories, Obvious vs Out-of-the-Box) ----------------
THATS_ODD_CATEGORIES: Dict[str, Dict[str, object]] = {
    "everyday": {
        "label": "Everyday Chaos",
        "emoji": "🏠",
        "prompts": [
            "Name something you would hate to drop down a storm drain.",
            "Name an excuse you give when you are 30 minutes late.",
            "Name something people pretend to understand when nodding politely.",
            "Name a sound that immediately wakes up everyone in the house.",
            "Name something you definitely shouldn't lend to a forgetful friend.",
            "Name an item always found at the bottom of a messy bag.",
            "Name a chore nobody volunteers to do first.",
            "Name something that instantly ruins a quiet elevator ride.",
            "Name a tiny inconvenience that feels disproportionately annoying.",
            "Name something people only clean right before guests arrive.",
        ],
    },
    "food_cravings": {
        "label": "Food & Cravings",
        "emoji": "🍜",
        "prompts": [
            "Name a terrible topping to discover on a birthday cake.",
            "Name a snack that is impossible to eat quietly in a cinema.",
            "Name something you eat straight out of the fridge at 2 AM.",
            "Name a food that tastes amazing hot and tragic cold.",
            "Name an ingredient that starts a debate at dinner.",
            "Name something you shouldn't order on a messy first date.",
            "Name a drink flavor that definitely should not exist.",
            "Name something that smells incredible from three streets away.",
            "Name a food that always ends up on your shirt.",
            "Name a dish you pretend you know how to cook from scratch.",
        ],
    },
    "travel_places": {
        "label": "Trips & Places",
        "emoji": "🧭",
        "prompts": [
            "Name the worst place to hear 'Oops, wrong button!'",
            "Name something you forgot to pack until you arrived at the airport.",
            "Name a place where whispering feels mandatory.",
            "Name an unexpected souvenir someone brings back from vacation.",
            "Name the worst seat to get stuck in on an 8-hour journey.",
            "Name a place where checking your phone feels risky.",
            "Name something you see in every tourist trap gift shop.",
            "Name a terrible place to bump into your old school teacher.",
            "Name an item that mysteriously vanishes during every group trip.",
            "Name a place that looks much bigger in photos than in real life.",
        ],
    },
    "pop_media": {
        "label": "Movies & Vibes",
        "emoji": "🎭",
        "prompts": [
            "Name a superpower that sounds cool until you actually have it.",
            "Name a cliché thing characters do right before trouble hits.",
            "Name a terrible ringtone to go off during a serious speech.",
            "Name a fictional vehicle you would actually drive to get groceries.",
            "Name a song everyone knows the chorus to but mumbles the verses.",
            "Name a hobby that instantly makes someone sound mysterious.",
            "Name a useless skill you would brag about on a game show.",
            "Name a movie prop you would steal for your living room.",
            "Name something a villain always wastes time doing instead of winning.",
            "Name an award category that doesn't exist yet but should.",
        ],
    },
    "wild_hypotheticals": {
        "label": "Wild & Weird",
        "emoji": "🛸",
        "prompts": [
            "Name the worst gift to bring to a housewarming party.",
            "Name something an alien would find bizarre about human mornings.",
            "Name an animal you definitely don't want as a roommate.",
            "Name something you shouldn't try to fix using only duct tape.",
            "Name a strange reason to get kicked out of a library.",
            "Name what you'd hide first if a medieval knight walked into your home.",
            "Name a terrible name for a luxury perfume.",
            "Name something you wouldn't touch even for free pizza.",
            "Name a job that sounds completely made up but probably exists.",
            "Name something you'd trade for an extra hour of sleep.",
        ],
    },
}

# ---------------- HIDDEN MOLE (Undercover Word & Category) ----------------
HIDDEN_MOLE_DECK: List[Dict[str, str]] = [
    {"category": "Food & Drink", "word": "Espresso"},
    {"category": "Food & Drink", "word": "Masala Chai"},
    {"category": "Food & Drink", "word": "Sushi Roll"},
    {"category": "Food & Drink", "word": "Mango Shake"},
    {"category": "Food & Drink", "word": "Garlic Bread"},
    {"category": "Food & Drink", "word": "Popcorn"},
    {"category": "Places", "word": "Airport Lounge"},
    {"category": "Places", "word": "Night Market"},
    {"category": "Places", "word": "Rooftop Cafe"},
    {"category": "Places", "word": "Water Park"},
    {"category": "Places", "word": "Library"},
    {"category": "Places", "word": "Bowling Alley"},
    {"category": "Objects", "word": "Umbrella"},
    {"category": "Objects", "word": "Headphones"},
    {"category": "Objects", "word": "Suitcase"},
    {"category": "Objects", "word": "Sunglasses"},
    {"category": "Objects", "word": "Candle"},
    {"category": "Objects", "word": "Power Bank"},
    {"category": "Activities", "word": "Karaoke"},
    {"category": "Activities", "word": "Road Trip"},
    {"category": "Activities", "word": "Camping"},
    {"category": "Activities", "word": "Ice Skating"},
    {"category": "Activities", "word": "Board Game Night"},
    {"category": "Activities", "word": "Stargazing"},
    {"category": "Animals", "word": "Chameleon"},
    {"category": "Animals", "word": "Penguin"},
    {"category": "Animals", "word": "Octopus"},
    {"category": "Animals", "word": "Flamingo"},
    {"category": "Animals", "word": "Hedgehog"},
    {"category": "Tech & Vibe", "word": "Smartwatch"},
    {"category": "Tech & Vibe", "word": "Podcast"},
    {"category": "Tech & Vibe", "word": "Drone"},
    {"category": "Tech & Vibe", "word": "Neon Sign"},
    {"category": "Tech & Vibe", "word": "Polaroid"},
]

# ---------------- SIGNAL GRID (5x5 Clue Word Board) ----------------
SIGNAL_GRID_WORDS: List[str] = [
    "ANCHOR", "APPLE", "ARMOR", "ARROW", "ATLAS", "AURORA", "AVALANCHE", "BALLOON",
    "BAMBOO", "BANANA", "BANK", "BARREL", "BATTERY", "BEACH", "BEAR", "BELL",
    "BICYCLE", "BLIZZARD", "BOLT", "BOMB", "BOOK", "BOOT", "BOTTLE", "BOW",
    "BRIDGE", "BRUSH", "BUBBLE", "BUCKET", "BUTTON", "CACTUS", "CAMERA", "CAMP",
    "CANDLE", "CANYON", "CAPTAIN", "CARD", "CARPET", "CASTLE", "CAVE", "CHAIN",
    "CHALK", "CHAMPION", "CHESS", "CHEST", "CIRCLE", "CLOCK", "CLOUD", "CLOVER",
    "COAST", "COBRA", "COFFEE", "COIN", "COMET", "COMPASS", "CORAL", "CROWN",
    "CRYSTAL", "CUP", "CURTAIN", "DANCE", "DESERT", "DIAMOND", "DICE", "DINOSAUR",
    "DOCTOR", "DOLPHIN", "DOOR", "DRAGON", "DRUM", "DUCK", "EAGLE", "EARTH",
    "ECHO", "ECLIPSE", "ENGINE", "ENVELOPE", "FEATHER", "FENCE", "FESTIVAL", "FIRE",
    "FLAG", "FLAME", "FLASH", "FLUTE", "FOREST", "FORK", "FOUNTAIN", "FOX",
    "FROST", "GALAXY", "GARDEN", "GATE", "GENIE", "GHOST", "GIANT", "GLACIER",
    "GLASS", "GLOVE", "GOLD", "GRAPE", "GRAVITY", "GUITAR", "HAMMER", "HARBOR",
    "HARP", "HAT", "HAWK", "HEART", "HELMET", "HONEY", "HORIZON", "HORN",
    "HORSE", "HOTEL", "ICEBERG", "IGLOO", "INK", "ISLAND", "IVORY", "JACKET",
    "JADE", "JAZZ", "JELLY", "JET", "JUNGLE", "KEY", "KING", "KITE",
    "KNIGHT", "LADDER", "LAGOON", "LAMP", "LANTERN", "LASER", "LAVA", "LEAF",
    "LEMON", "LENS", "LIGHTHOUSE", "LION", "LOCK", "LOTUS", "MAGNET", "MAP",
    "MARBLE", "MASK", "MAZE", "MEDAL", "MELODY", "METEOR", "MIRROR", "MIST",
    "MOON", "MOUNTAIN", "MOUSE", "MUSEUM", "MUSIC", "NEEDLE", "NET", "NIGHT",
    "NINJA", "NOODLE", "NORTH", "NOTE", "OASIS", "OCEAN", "OCTOPUS", "OLIVE",
    "OPERA", "ORBIT", "ORCHARD", "OWL", "PALACE", "PANDA", "PAPER", "PARACHUTE",
    "PEARL", "PENGUIN", "PEPPER", "PHOENIX", "PIANO", "PILOT", "PINE", "PIRATE",
    "PLANET", "POCKET", "POISON", "PORTAL", "PRISM", "PUZZLE", "PYRAMID", "QUARTZ",
    "QUEEN", "RADAR", "RAINBOW", "RAVEN", "REEF", "RING", "RIVER", "ROBOT",
    "ROCKET", "ROOF", "ROSE", "RUBY", "SADDLE", "SAIL", "SAND", "SATELLITE",
    "SCALE", "SCARF", "SCHOOL", "SCORPION", "SCREEN", "SCROLL", "SEAL", "SHADOW",
    "SHARK", "SHELL", "SHIELD", "SHIP", "SHOE", "SIGNAL", "SILVER", "SKETCH",
    "SMOKE", "SNOW", "SOLAR", "SPARK", "SPHERE", "SPIDER", "SPIRAL", "SPRING",
    "SPY", "STAGE", "STAR", "STATUE", "STEAM", "STONE", "STORM", "STREAM",
    "SUBMARINE", "SUGAR", "SUN", "SWAN", "SWORD", "TABLE", "TAIL", "TEMPLE",
    "TENT", "THUNDER", "TICKET", "TIGER", "TIMBER", "TOAST", "TORCH", "TOWER",
    "TRACK", "TRAIN", "TREASURE", "TREE", "TRIANGLE", "TROPHY", "TUNNEL", "TURTLE",
    "UMBRELLA", "UNICORN", "VALLEY", "VAULT", "VELVET", "VIKING", "VIOLIN", "VOLCANO",
    "VOYAGE", "WAVE", "WHALE", "WHEEL", "WHISTLE", "WIND", "WINDOW", "WING",
    "WINTER", "WIZARD", "WOLF", "WOOD", "WOOL", "ZEBRA", "ZENITH", "ZODIAC",
]

# ---------------- BLITZ QUIZ (Emoji Riddles & True/False) ----------------
BLITZ_QUIZ_DECK: List[Dict[str, object]] = [
    {
        "kind": "emoji",
        "prompt": "🦁 👑 🌅",
        "hint": "Classic animated movie",
        "options": ["The Lion King", "Madagascar", "Jungle Book", "Mufasa's Zoo"],
        "answer": 0,
    },
    {
        "kind": "emoji",
        "prompt": "🕷️ 🧑 🕸️",
        "hint": "Friendly neighborhood hero",
        "options": ["Ant-Man", "Spider-Man", "Web Master", "Venom"],
        "answer": 1,
    },
    {
        "kind": "emoji",
        "prompt": "🚢 🧊 💔",
        "hint": "Famous ocean romance film",
        "options": ["Ice Age", "Frozen", "Titanic", "Aquaman"],
        "answer": 2,
    },
    {
        "kind": "emoji",
        "prompt": "⚡ 👓 🧙‍♂️",
        "hint": "Boy wizard saga",
        "options": ["Doctor Strange", "Harry Potter", "Percy Jackson", "Merlin"],
        "answer": 1,
    },
    {
        "kind": "emoji",
        "prompt": "👻 🚫 🔫",
        "hint": "Who you gonna call?",
        "options": ["Ghostbusters", "Casper", "Poltergeist", "Luigi's Mansion"],
        "answer": 0,
    },
    {
        "kind": "emoji",
        "prompt": "🎈 🏠 👴",
        "hint": "Flying house adventure",
        "options": ["The Wizard of Oz", "Up", "Inside Out", "Cloudy"],
        "answer": 1,
    },
    {
        "kind": "emoji",
        "prompt": "🦖 🏞️ 🚙",
        "hint": "Prehistoric theme park",
        "options": ["Ice Age", "Godzilla", "Jurassic Park", "King Kong"],
        "answer": 2,
    },
    {
        "kind": "emoji",
        "prompt": "🐀 👨‍🍳 🍝",
        "hint": "Tiny chef in Paris",
        "options": ["Ratatouille", "Stuart Little", "Garfield", "Cloudy Meatballs"],
        "answer": 0,
    },
    {
        "kind": "emoji",
        "prompt": "❄️ 👸 ⛄",
        "hint": "Let it go!",
        "options": ["Snow White", "Frozen", "Narnia", "Brave"],
        "answer": 1,
    },
    {
        "kind": "emoji",
        "prompt": "🚀 🦝 🌳",
        "hint": "Cosmic Marvel squad",
        "options": ["Star Wars", "Interstellar", "Guardians of the Galaxy", "E.T."],
        "answer": 2,
    },
    {
        "kind": "tf",
        "prompt": "Honey never spoils — archaeologists have found 3,000-year-old edible honey in tombs.",
        "hint": "True or False?",
        "options": ["TRUE", "FALSE"],
        "answer": 0,
    },
    {
        "kind": "tf",
        "prompt": "Octopuses have two hearts and green blood.",
        "hint": "True or False?",
        "options": ["TRUE", "FALSE"],
        "answer": 1,
    },
    {
        "kind": "tf",
        "prompt": "Bananas are botanically classified as berries, while strawberries are not.",
        "hint": "True or False?",
        "options": ["TRUE", "FALSE"],
        "answer": 0,
    },
    {
        "kind": "tf",
        "prompt": "A day on Venus is longer than a year on Venus.",
        "hint": "True or False?",
        "options": ["TRUE", "FALSE"],
        "answer": 0,
    },
    {
        "kind": "tf",
        "prompt": "Goldfish only have a 3-second memory span.",
        "hint": "True or False?",
        "options": ["TRUE", "FALSE"],
        "answer": 1,
    },
    {
        "kind": "tf",
        "prompt": "Sharks existed on Earth before trees did.",
        "hint": "True or False?",
        "options": ["TRUE", "FALSE"],
        "answer": 0,
    },
    {
        "kind": "tf",
        "prompt": "The Eiffel Tower grows taller in the summer due to thermal expansion.",
        "hint": "True or False?",
        "options": ["TRUE", "FALSE"],
        "answer": 0,
    },
    {
        "kind": "tf",
        "prompt": "Mount Everest is the farthest point from the Earth's center.",
        "hint": "True or False?",
        "options": ["TRUE", "FALSE"],
        "answer": 1,
    },
]

FAMILY_BLOCKLIST = {
    "damn", "hell", "crap", "suck", "stupid", "idiot", "shit", "fuck", "bitch", "ass", "bastard", "dick",
}


def filter_family_text(text: str, enabled: bool) -> str:
    """Replace blocked words with sparkles when Family-Friendly mode is active."""
    if not enabled or not text:
        return text
    import re
    def _sub(match):
        word = match.group(0)
        return "✨" * min(4, len(word)) if word.lower() in FAMILY_BLOCKLIST else word
    return re.sub(r"\b[a-zA-Z]+\b", _sub, text)


def get_pack_catalog() -> List[Dict[str, object]]:
    """Return metadata for Ink Rush word pack selection."""
    return [
        {
            "id": pack_id,
            "label": str(info["label"]),
            "emoji": str(info["emoji"]),
            "count": len(info["words"]),
        }
        for pack_id, info in WORD_PACKS.items()
    ]


def get_thats_odd_categories() -> List[Dict[str, object]]:
    """Return metadata for the 5 That's Odd categories."""
    return [
        {
            "id": cid,
            "label": str(info["label"]),
            "emoji": str(info["emoji"]),
            "count": len(info["prompts"]),
        }
        for cid, info in THATS_ODD_CATEGORIES.items()
    ]


def collect_words(pack_ids: List[str], custom_words: List[str], custom_only: bool) -> List[str]:
    """Build a deduplicated list of candidate words for Ink Rush."""
    cleaned_custom = []
    seen = set()
    for raw in custom_words:
        word = " ".join(raw.strip().lower().split())
        if 2 <= len(word) <= 32 and word not in seen:
            seen.add(word)
            cleaned_custom.append(word)

    if custom_only and cleaned_custom:
        return cleaned_custom

    pool: List[str] = list(cleaned_custom)
    selected_packs = [pid for pid in pack_ids if pid in WORD_PACKS]
    if not selected_packs:
        selected_packs = list(WORD_PACKS.keys())

    for pid in selected_packs:
        for w in WORD_PACKS[pid]["words"]:  # type: ignore[index]
            wl = str(w).strip().lower()
            if wl not in seen:
                seen.add(wl)
                pool.append(wl)

    return pool
