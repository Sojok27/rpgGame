// Static game data. Everything that defines "what exists" in the world lives here.

// Store tiers unlock as the player levels up.
// Tier 5 is New Game+ stock: its items are also marked ngOnly.
const TIER_UNLOCK_LEVEL = { 1: 1, 2: 4, 3: 8, 4: 12, 5: 18 };

const ITEMS = {
    // ---- Weapons: power adds to attack; durability drops by 1 per swing. ----
    stick:      { type: "weapon", name: "Stick", power: 5, price: 0, durability: Infinity, tier: 0, desc: "Better than nothing. Barely." },
    sword:      { type: "weapon", name: "Iron Sword", power: 18, price: 40, durability: 25, tier: 1, desc: "Reliable and sharp." },
    dagger:     { type: "weapon", name: "Dagger", power: 22, price: 70, durability: 30, tier: 1, crit: 0.15, desc: "Quick blade. +15% critical chance." },
    knuckles:   { type: "weapon", name: "Spiked Knuckles", power: 30, price: 140, durability: 35, tier: 2, desc: "Up close and brutal." },
    spear:      { type: "weapon", name: "War Spear", power: 42, price: 220, durability: 40, tier: 2, desc: "Reach and power." },
    runeblade:  { type: "weapon", name: "Runeblade", power: 58, price: 420, durability: 45, tier: 3, crit: 0.05, desc: "Hums with old magic." },
    frostbrand: { type: "weapon", name: "Frostbrand", power: 70, price: 650, durability: 50, tier: 4, pierce: 0.5, desc: "Ignores half of enemy armor." },
    dragonbane: { type: "weapon", name: "Dragonbane", power: 85, price: 900, durability: 60, tier: 4, bonusVs: "dragon", desc: "+50% damage against dragonkind." },
    starfall:   { type: "weapon", name: "Starfall Blade", power: 110, price: 1600, durability: 70, tier: 5, ngOnly: true, crit: 0.1, desc: "Forged from the Dragon's own hoard. +10% critical chance." },

    // ---- Armor: defense is flat damage reduction. ----
    cloth:       { type: "armor", name: "Cloth Tunic", defense: 0, price: 0, tier: 0, desc: "Keeps the wind off." },
    leather:     { type: "armor", name: "Leather Armor", defense: 3, price: 60, tier: 1, desc: "Light and supple." },
    chain:       { type: "armor", name: "Chainmail", defense: 7, price: 160, tier: 2, desc: "Turns aside blades." },
    plate:       { type: "armor", name: "Plate Armor", defense: 12, price: 360, tier: 3, desc: "Heavy, but you will live." },
    dragonscale: { type: "armor", name: "Dragonscale Mail", defense: 18, price: 700, tier: 4, fireResist: 0.5, desc: "Halves fire damage." },
    aegis:       { type: "armor", name: "Aegis Plate", defense: 26, price: 1400, tier: 5, ngOnly: true, fireResist: 0.25, desc: "Blunts fire by a quarter." },

    // ---- Accessories: one passive each. ----
    gold_ring:    { type: "accessory", name: "Gold Ring", passive: "gold", value: 0.3, price: 90, tier: 1, desc: "+30% gold from battles." },
    lucky_charm:  { type: "accessory", name: "Lucky Charm", passive: "crit", value: 0.1, price: 120, tier: 1, desc: "+10% critical chance." },
    swift_boots:  { type: "accessory", name: "Swift Boots", passive: "dodge", value: 0.12, price: 160, tier: 2, desc: "12% chance to dodge attacks." },
    scholar_tome: { type: "accessory", name: "Scholar's Tome", passive: "xp", value: 0.25, price: 180, tier: 2, desc: "+25% experience." },
    ember_amulet: { type: "accessory", name: "Ember Amulet", passive: "fireResist", value: 0.5, price: 320, tier: 3, desc: "Halves fire damage." },
    vampire_fang: { type: "accessory", name: "Vampire Fang", passive: "lifesteal", value: 0.1, price: 420, tier: 3, desc: "Heal 10% of damage dealt." },
    titan_belt:   { type: "accessory", name: "Titan's Belt", passive: "damage", value: 0.15, price: 600, tier: 4, desc: "+15% damage dealt." },
    phoenix_feather: { type: "accessory", name: "Phoenix Feather", passive: "revive", value: 0.3, price: 1500, tier: 5, ngOnly: true, desc: "Once per fight, rise from a killing blow at 30% health." },

    // ---- Consumables: stack in the bag. ----
    potion_s:        { type: "consumable", name: "Small Potion", heal: 30, price: 10, tier: 1, desc: "Restores 30 health." },
    potion_m:        { type: "consumable", name: "Medium Potion", heal: 75, price: 25, tier: 1, desc: "Restores 75 health." },
    potion_l:        { type: "consumable", name: "Large Potion", heal: 160, price: 55, tier: 2, desc: "Restores 160 health." },
    antidote:        { type: "consumable", name: "Antidote", cure: ["poison", "burn"], price: 15, tier: 1, desc: "Cures poison and burn." },
    smoke_bomb:      { type: "consumable", name: "Smoke Bomb", flee: true, price: 30, tier: 1, combatOnly: true, desc: "Guaranteed escape (not from bosses)." },
    strength_elixir: { type: "consumable", name: "Strength Elixir", buff: "strength", turns: 3, price: 45, tier: 2, combatOnly: true, desc: "+50% damage for 3 turns." },
    fire_ward:       { type: "consumable", name: "Fire Ward", buff: "fireward", turns: 2, price: 60, tier: 3, combatOnly: true, desc: "Immune to fire for 2 turns." }
};

const SLOT_TYPES = ["weapon", "armor", "accessory"];
const SELL_RATIO = 0.5;

// ---- Enemies ----
// traits: poison (chance to poison), burn (chance to burn), stun (chance to stun), double_strike,
//         lifesteal, gold_steal, reflect, heal (self-heal below half health)
// kind "dragon" takes bonus damage from Dragonbane.
const MONSTERS = {
    // Cave
    slime:      { name: "Slime", level: 1, health: 20, attack: 7, defense: 0, xp: 12, gold: 8, traits: {}, drops: [{ id: "potion_s", chance: 0.3 }] },
    bat:        { name: "Cave Bat", level: 2, health: 18, attack: 9, defense: 0, xp: 20, gold: 12, traits: { double_strike: 0.4 }, drops: [{ id: "potion_s", chance: 0.2 }] },
    beast:      { name: "Fanged Beast", level: 3, health: 45, attack: 13, defense: 1, xp: 36, gold: 25, traits: {}, drops: [{ id: "potion_s", chance: 0.4 }] },
    cave_troll: { name: "Cave Troll", level: 5, health: 130, attack: 16, defense: 3, xp: 150, gold: 120, boss: true, traits: {}, drops: [{ id: "potion_m", chance: 1 }, { id: "potion_m", chance: 0.5 }] },

    // Haunted Forest
    spider:       { name: "Giant Spider", level: 4, health: 72, attack: 19, defense: 2, xp: 50, gold: 30, traits: { poison: 0.4 }, drops: [{ id: "antidote", chance: 0.4 }] },
    bandit:       { name: "Bandit", level: 5, health: 84, attack: 21, defense: 2, xp: 62, gold: 55, traits: { gold_steal: 0.35 }, drops: [{ id: "smoke_bomb", chance: 0.3 }] },
    dire_wolf:    { name: "Dire Wolf", level: 6, health: 104, attack: 25, defense: 3, xp: 75, gold: 40, traits: { lifesteal: 0.5 }, drops: [{ id: "potion_m", chance: 0.3 }] },
    forest_witch: { name: "Forest Witch", level: 8, health: 247, attack: 28, defense: 4, xp: 290, gold: 220, boss: true, traits: { heal: 2, poison: 0.3 }, drops: [{ id: "antidote", chance: 1 }, { id: "strength_elixir", chance: 1 }] },

    // Abandoned Mines
    goblin:        { name: "Goblin Miner", level: 8, health: 124, attack: 30, defense: 3, xp: 98, gold: 70, traits: { gold_steal: 0.25 }, drops: [{ id: "potion_m", chance: 0.35 }] },
    skeleton:      { name: "Skeleton Warrior", level: 9, health: 130, attack: 32, defense: 8, xp: 110, gold: 60, traits: {}, drops: [{ id: "potion_l", chance: 0.2 }] },
    golem:         { name: "Rock Golem", level: 10, health: 208, attack: 35, defense: 10, xp: 130, gold: 80, traits: { reflect: 0.15 }, drops: [{ id: "potion_l", chance: 0.3 }] },
    mine_overseer: { name: "Mine Overseer", level: 12, health: 390, attack: 40, defense: 6, xp: 450, gold: 380, boss: true, traits: { double_strike: 0.5 }, drops: [{ id: "potion_l", chance: 1 }, { id: "strength_elixir", chance: 1 }] },

    // Frozen Peaks
    ice_wraith:  { name: "Ice Wraith", level: 12, health: 195, attack: 42, defense: 6, xp: 150, gold: 95, traits: { stun: 0.3 }, drops: [{ id: "potion_l", chance: 0.3 }] },
    frost_giant: { name: "Frost Giant", level: 13, health: 299, attack: 50, defense: 10, xp: 170, gold: 110, traits: {}, drops: [{ id: "potion_l", chance: 0.4 }] },
    harpy:       { name: "Harpy", level: 14, health: 208, attack: 40, defense: 5, xp: 165, gold: 100, traits: { double_strike: 0.5 }, drops: [{ id: "smoke_bomb", chance: 0.3 }] },
    wyvern:      { name: "Wyvern", level: 16, health: 546, attack: 55, defense: 8, xp: 650, gold: 520, boss: true, kind: "dragon", traits: { burn: 0.4 }, drops: [{ id: "fire_ward", chance: 1 }, { id: "fire_ward", chance: 1 }] },

    // Dragon's Lair
    drake:   { name: "Drake", level: 16, health: 338, attack: 52, defense: 8, xp: 220, gold: 150, kind: "dragon", traits: { burn: 0.35 }, drops: [{ id: "fire_ward", chance: 0.35 }] },
    cultist: { name: "Dragon Cultist", level: 17, health: 286, attack: 48, defense: 6, xp: 230, gold: 170, traits: { poison: 0.35, heal: 1 }, drops: [{ id: "potion_l", chance: 0.5 }] },
    dragon:  { name: "The Dragon", level: 20, health: 1600, attack: 75, defense: 12, xp: 3000, gold: 2500, boss: true, final: true, kind: "dragon", traits: {}, drops: [] }
};
Object.keys(MONSTERS).forEach(id => { MONSTERS[id].id = id; });

// ---- Final boss tuning ----
const DRAGON = {
    phase2At: 0.6,            // fraction of health where it takes flight
    phase3At: 0.25,           // fraction of health where it enrages
    airborneHitPenalty: 0.75, // player hit chance multiplier while it is flying
    enrageMultiplier: 1.5,
    enrageHeal: 0.1,          // one-time heal on entering phase 3
    fireBreath: 0.8,          // of attack
    infernoFraction: 0.7,     // of player max health
    infernoEvery: 3,          // turns between Inferno charges in phase 3
    levelScaling: 0.06,       // extra stats per player level above the lair's entry level
    drake: { name: "Drake Whelp", health: 180, attack: 45, defense: 6 }
};

// Each New Game+ cycle makes every enemy tougher and more rewarding.
const NG_PLUS = { health: 1.25, attack: 1.15, reward: 1.25 };

const TRAIT_LABELS = {
    poison: "Venomous", burn: "Fire", stun: "Chilling", double_strike: "Double Strike",
    lifesteal: "Lifesteal", gold_steal: "Pickpocket", reflect: "Reflects Damage", heal: "Self-Heal"
};

// Emoji drawn on the generated portrait when a monster has no image file.
const MONSTER_GLYPHS = {
    slime: "🟢", bat: "🦇", beast: "🐗", cave_troll: "👹",
    spider: "🕷️", bandit: "🥷", dire_wolf: "🐺", forest_witch: "🧙",
    goblin: "👺", skeleton: "💀", golem: "🗿", mine_overseer: "⛏️",
    ice_wraith: "👻", frost_giant: "🧊", harpy: "🦅", wyvern: "🐲",
    drake: "🦎", cultist: "🕯️", dragon: "🐉", drake_whelp: "🦎"
};

// ---- Combat skills ----
// Focus is the resource skills spend. It refills a little every round, faster when you Defend.
const FOCUS = { max: 5, start: 2, perTurn: 1, defendBonus: 1 };

// hit: chance to land; mult: damage multiplier; wear: weapon uses spent; level: when it unlocks.
const SKILLS = {
    heavy:   { name: "Heavy Strike", level: 1, cost: 2, hit: 0.65, mult: 1.8, wear: 2, critBonus: 0.1,
               desc: "A slow, brutal swing. 1.8x damage, +10% crit, wears the weapon twice." },
    bash:    { name: "Stunning Blow", level: 3, cost: 2, hit: 0.8, mult: 0.8, wear: 1, stagger: true,
               desc: "Light damage. The enemy loses its next move; bosses hit for half instead." },
    wind:    { name: "Second Wind", level: 6, cost: 3, healFrac: 0.25, cure: ["poison", "burn"],
               desc: "Recover 25% of max health and shake off poison and burn." },
    execute: { name: "Finisher", level: 10, cost: 3, hit: 0.85, mult: 1.2, wear: 1, executeBelow: 0.3, executeMult: 2.5,
               desc: "1.2x damage, or 2.5x against a target below 30% health." }
};
const SKILL_ORDER = ["heavy", "bash", "wind", "execute"];

// Every ordinary enemy sometimes winds up a telegraphed heavy hit. Defend or stun through it.
const CRUSH = { chance: 0.2, mult: 1.8 };

// ---- Gear drops ----
// Dropped weapons and armor come in rarities that raise power, defense and resale value.
const RARITIES = {
    fine: { name: "Fine", bonus: 0.15 },
    rare: { name: "Rare", bonus: 0.3 },
    epic: { name: "Epic", bonus: 0.5 }
};
const GEAR_DROP = {
    chance: 0.12,          // ordinary enemies
    bossFirst: 1,          // first time a boss falls
    bossRematch: 0.25,
    odds: [["fine", 0.6], ["rare", 0.3], ["epic", 0.1]],
    bossOdds: [["rare", 0.65], ["epic", 0.35]]
};
const BOSS_RESPAWN_MS = 60000;      // a beaten boss is back on its map after this, or when you re-enter
const BOSS_TOWN_SECONDS = 15;       // after a boss falls, how long to choose before being taken to town
const REPAIR_RATIO = 0.4;   // a full repair costs this share of the weapon's price

// ---- Perks ----
// Every level after the first grants one perk point to spend on the Hero screen.
const PERKS = {
    might:     { name: "Might", value: 2, desc: "+2 attack." },
    vigor:     { name: "Vigor", value: 12, desc: "+12 max health." },
    guard:     { name: "Guard", value: 1, desc: "+1 defense." },
    precision: { name: "Precision", value: 0.02, desc: "+2% critical chance." }
};
const PERK_ORDER = ["might", "vigor", "guard", "precision"];

// ---- New Game+ elites ----
// From New Game+ on, ordinary enemies are sometimes Elite: tougher, richer, and always carrying gear.
const ELITE = { chance: 0.2, health: 1.4, attack: 1.3, reward: 2 };

// ---- Exploration ----
const EVENT_CHANCE = 0.22;   // share of Explore attempts that find something other than a fight
const EVENT_REFILL_KILLS = 6;   // on a walkable map, a used chest or shrine is ready again after this many kills
const EVENT_WEIGHTS = [["chest", 3], ["shrine", 2], ["campfire", 2], ["merchant", 2], ["hideout", 1]];

// ---- Bounties ----
const QUESTS = { offers: 3, maxActive: 2, goldRatio: 0.8, xpRatio: 0.5 };

// ---- Achievements (the unlock conditions live in state.js) ----
const ACHIEVEMENTS = [
    { id: "first_blood", name: "First Blood", desc: "Win your first fight." },
    { id: "hunter", name: "Hunter", desc: "Defeat 50 enemies." },
    { id: "troll_slayer", name: "Under the Hill", desc: "Defeat the Cave Troll." },
    { id: "witch_slayer", name: "Hex Breaker", desc: "Defeat the Forest Witch." },
    { id: "overseer_slayer", name: "Shift's Over", desc: "Defeat the Mine Overseer." },
    { id: "wyvern_slayer", name: "Sky Hunter", desc: "Defeat the Wyvern." },
    { id: "dragonslayer", name: "Dragon's Reckoning", desc: "Defeat the Dragon." },
    { id: "flawless", name: "Untouched", desc: "Win a fight at full health." },
    { id: "close_call", name: "Close Call", desc: "Win a fight with 10% health or less." },
    { id: "veteran", name: "Veteran", desc: "Reach level 10." },
    { id: "legend", name: "Legend", desc: "Reach level 20." },
    { id: "hoarder", name: "Hoarder", desc: "Hold 1,000 gold at once." },
    { id: "treasure", name: "Treasure Hunter", desc: "Own an Epic item." },
    { id: "bounty_hunter", name: "Bounty Hunter", desc: "Complete 5 bounties." },
    { id: "again", name: "Once More", desc: "Begin New Game+." },
    { id: "elite_killer", name: "Giant Killer", desc: "Defeat an Elite enemy." }
];

// ---- Credits ----
// Shown on the title screen; the licences require it. Keep in step with img/CREDITS.md.
const CREDITS = [
    ["Heroes, armor and weapons", "Johannes Sjölund (wulax), \"[LPC] Medieval fantasy character sprites\", opengameart.org", "CC-BY-SA 3.0"],
    ["Liberated Pixel Cup base art", "Lanea Zimmerman (Sharm), Stephen Challener (Redshrike), Charles Sanchez (CharlesGabriel), Manuel Riecke (MrBeast), Daniel Armstrong (HughSpectrum), opengameart.org", "CC-BY-SA 3.0"],
    ["Terrain, buildings and objects", "LPC Tile Atlas and Atlas2 by Adrix89, combining work by Lanea Zimmerman, Casper Nilsson, Daniel Eddeland, Johann Charlot, Skyler Robert Colladay, Barbara Rivera, Chris Phillips, Leo Villeveygoux, Mark Weyer and many others, all listed in the files beside the images", "CC-BY-SA 3.0"],
    ["Forest and cavern tiles", "Tuomo Untinen (Reemax), with Lanea Zimmerman, Hyptosis, Johann C, Manuel Riecke, William Thompson, Daniel Eddeland and Johannes Sjölund", "CC-BY-SA 3.0"],
    ["Mine objects", "\"[LPC] Mine\" by bluecarrot16, Lanea Zimmerman (Sharm), Ivan Voirol and Reemax", "CC-BY 4.0"],
    ["Snow, ice and mountains", "\"[LPC] Terrains\" and \"[LPC] Mountains\" by bluecarrot16, combining work by Lanea Zimmerman (Sharm), Daniel Eddeland, Jetrel, Zabin, Hyptosis, Casper Nilsson, Buko Studios, ZaPaper, ElizaWy, Rayane Félix and others, all listed in the files beside the images", "CC-BY-SA 3.0"],
    ["Snowy pines and mountain hut", "Demetrius, \"LPC Winter Tiles\"", "CC-BY 3.0"],
    ["Slime, bat and ghost", "Charles Sanchez (CharlesGabriel), bagzie, bluecarrot16; death animations by pvigier", "CC-BY-SA 3.0"],
    ["Wild boar and boarman", "BenCreating, based on work by Daniel Eddeland (daneeklu) and the LPC wolf", "CC-BY-SA 3.0"],
    ["Drakes", "Nila122, \"Drakes and lizardfolk\"", "CC-BY-SA 3.0"],
    ["Spider, wolf, goblin and golem", "Stephen \"Redshrike\" Challener (artist), William.Thompsonj (contributor)", "CC-BY 3.0"],
    ["Harpy and frost giant", "Assembled from \"[LPC] Wings\" by JaidynReiman, ElizaWy and Redshrine; \"[LPC] modular bodies and heads\" by Baŝto, dalonedrau and ElizaWy; orc head and beard by Stephen Challener (Redshrike), Matthew Krohn, bluecarrot16 and JaidynReiman; clothing by Johannes Sjölund (wulax)", "CC-BY-SA 3.0, OGA-BY 3.0"],
    ["The Dragon and wyvern", "ZaPaper for Buko Studios, \"Red Dragon\"; flying rework by AntumDeluge (Jordan Irwin)", "CC-BY 3.0"],
    ["Phaser 3", "Richard Davey, Phaser Studio Inc.", "MIT"]
];

// ---- World map ----
const ZONE_GLYPHS = { town: "🏘️", cave: "🕳️", forest: "🌲", mines: "⛏️", peaks: "🏔️", lair: "🌋" };
const MAP_NODES = { town: [60, 232], cave: [165, 150], forest: [270, 228], mines: [372, 132], peaks: [468, 200], lair: [542, 76] };

// Player statuses during a fight.
const STATUS_LABELS = {
    poison: "Poison", burn: "Burn", stun: "Stun", weakened: "Weakened",
    strength: "Strength", fireward: "Fire Ward", defend: "Defending"
};

// ---- Townsfolk on the town map ----
// Each conversation shows the next line.
const TOWNSFOLK = {
    smith: { name: "the Smith", lines: ["\"Blades wear out. Bring yours back before it breaks and I will save you the price of a new one.\"", "\"That door behind me is the forge. Mind the sparks.\""] },
    trader: { name: "the Trinket Trader", lines: ["\"One charm at a time, friend. Wear two and they sulk.\"", "\"Swift Boots sell best to people who have already met the bandits.\""] },
    clerk: { name: "the Clerk", lines: ["\"Read the board, take the work, come back alive. In that order.\"", "\"Two bounties at a time. The third man who asked for three never came back for any.\""] },
    innkeeper: { name: "the Innkeeper", lines: ["\"A bed fixes most things. Not dragons, but most things.\"", "\"My sons will fetch you if you fall out there. They charge by the pound.\""] },
    guard: { name: "the Guard", lines: ["\"The Cave is right behind me. Slimes near the entrance, worse further in.\"", "\"Something big lives past the lake. When it winds up, Defend. Trust me.\""] },
    child: { name: "the Baker's Boy", lines: ["\"I touched a slime once. It was cold!\"", "\"Are you going to fight the dragon? Can I have your stick if you don't come back?\""] },
    villager: { name: "a Villager", lines: ["\"The east road goes to the forest. Nobody takes it for pleasure any more.\"", "\"Listen at night and you can hear the mountain breathe.\""] }
};

// ---- Zones ----
// map: the walkable map in js/maps/ for this zone. Zones without one use the text screen.
const ZONES = [
    {
        id: "cave", name: "The Cave", minLevel: 1, map: "cave",
        desc: "Damp tunnels just outside town. Slimes and bats, and something heavier that drags its knuckles.",
        enemies: [{ id: "slime", weight: 5 }, { id: "bat", weight: 4 }, { id: "beast", weight: 3 }],
        boss: "cave_troll"
    },
    {
        id: "forest", name: "Haunted Forest", minLevel: 4, map: "forest",
        desc: "The trees whisper. Webs hang thick between them and bandits hide in the fog.",
        enemies: [{ id: "spider", weight: 4 }, { id: "bandit", weight: 4 }, { id: "dire_wolf", weight: 3 }],
        boss: "forest_witch"
    },
    {
        id: "mines", name: "Abandoned Mines", minLevel: 8, map: "mines",
        desc: "Picks still ring in the deep. The miners never left; they just stopped being alive.",
        enemies: [{ id: "goblin", weight: 4 }, { id: "skeleton", weight: 4 }, { id: "golem", weight: 2 }],
        boss: "mine_overseer"
    },
    {
        id: "peaks", name: "Frozen Peaks", minLevel: 12, map: "peaks",
        desc: "Wind that cuts like glass. Giants stride between the drifts and wraiths ride the blizzard.",
        enemies: [{ id: "ice_wraith", weight: 4 }, { id: "frost_giant", weight: 3 }, { id: "harpy", weight: 4 }],
        boss: "wyvern"
    },
    {
        id: "lair", name: "Dragon's Lair", minLevel: 15, map: "lair",
        desc: "The mountain is hollow and it breathes. Cultists chant in the heat. Beyond them, the Dragon waits.",
        enemies: [{ id: "drake", weight: 1 }, { id: "cultist", weight: 1 }],
        boss: "dragon"
    }
];

// ---- Progression ----
const BASE_HEALTH = 100;
const HEALTH_PER_LEVEL = 12;
const MAX_LEVEL = 30;

function xpToNext(level) {
    return Math.floor(20 * Math.pow(level, 1.35));
}

function innPrice(level) {
    return 10 + level * 5;
}
