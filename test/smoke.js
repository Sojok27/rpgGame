// Smoke test: loads the game scripts in page order against a stub DOM and plays through it.
// Run with `npm test` (or `node test/smoke.js`). Exits non-zero on any error.
//
// It catches the mistakes a no-build project is prone to: a script that fails to load, a
// function that went missing, a duplicate declaration across files, or a crash mid-fight.

const vm = require("vm");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const SCRIPTS = ["data", "state", "audio", "sprites", "ui", "fx", "combat", "world", "main"];

// A DOM stand-in where every property, call and assignment succeeds.
const stub = () => new Proxy(function () {}, {
    get: (t, k) => {
        if (k === Symbol.toPrimitive) return () => "";
        if (k === Symbol.iterator || k === "then") return undefined;
        if (k === "length") return 0;
        if (k === "forEach") return () => {};
        return (t[k] ??= stub());
    },
    set: (t, k, v) => { t[k] = v; return true; },
    apply: () => stub(),
    construct: () => stub()
});

const store = {};
const timers = [];
const sandbox = {
    console, Math, JSON, Date, Promise, parseInt, Number, String, Object, Array, Boolean, Infinity, Symbol,
    setTimeout: fn => { timers.push(fn); },
    setInterval: () => 0,
    document: stub(),
    localStorage: {
        getItem: k => (k in store ? store[k] : null),
        setItem: (k, v) => { store[k] = String(v); },
        removeItem: k => { delete store[k]; }
    },
    matchMedia: () => ({ matches: false }),
    addEventListener: () => {},
    drain: () => { let n = 0; while (timers.length && n++ < 10000) timers.shift()(); }
};
const ctx = vm.createContext(sandbox);
ctx.window = ctx;

let failed = false;
const fail = message => { failed = true; console.error("FAIL  " + message); };
const pass = message => console.log("ok    " + message);

// 1. Every script loads, and no two scripts are the same file.
const sources = {};
for (const name of SCRIPTS) {
    sources[name] = fs.readFileSync(path.join(root, "js", name + ".js"), "utf8");
    try {
        new vm.Script(sources[name], { filename: `js/${name}.js` }).runInContext(ctx);
        pass(`js/${name}.js loads`);
    } catch (error) {
        fail(`js/${name}.js failed to load: ${error.name}: ${error.message}`);
    }
}
SCRIPTS.forEach((a, i) => SCRIPTS.slice(i + 1).forEach(b => {
    if (sources[a] === sources[b]) fail(`js/${a}.js and js/${b}.js have identical contents`);
}));

// 2. The functions and tables that other files rely on all exist.
const required = ["startBattle", "lose", "town", "titleScreen", "zoneScreen", "deathScreen", "victoryScreen", "easterEgg",
    "intentInfo", "playerTurn", "render", "setActions", "saveGame", "loadGame", "rollGearDrop", "gearView"];
for (const name of required) {
    if (vm.runInContext(`typeof ${name}`, ctx) !== "function") fail(`${name}() is not defined`);
}
for (const name of ["ITEMS", "MONSTERS", "ZONES", "STATUS_LABELS", "SKILLS", "RARITIES", "MONSTER_GLYPHS"]) {
    if (vm.runInContext(`typeof ${name}`, ctx) !== "object") fail(`${name} is not defined`);
}
if (failed) process.exit(1);
pass("required functions and tables exist");

// 3. Every walkable map is well formed, names real things, and can be explored on foot.
for (const file of fs.readdirSync(path.join(root, "js", "maps"))) {
    const map = require(path.join(root, "js", "maps", file));
    const name = file.replace(".js", "");
    const problem = message => fail(`js/maps/${file}: ${message}`);
    const tileLayers = map.layers.filter(l => l.type === "tilelayer");
    tileLayers.forEach(l => { if (l.data.length !== map.width * map.height) problem(`layer ${l.name} has the wrong size`); });
    map.tilesets.forEach(t => { if (!fs.existsSync(path.join(root, "js", "maps", t.image))) problem(`missing image ${t.image}`); });
    const walls = tileLayers.find(l => l.name === "collision").data;
    const things = map.layers.find(l => l.name === "things").objects.map(o => ({
        ...Object.fromEntries((o.properties || []).map(p => [p.name, p.value])), name: o.name, type: o.type,
        x: Math.floor((o.x + o.width / 2) / 32), y: Math.floor((o.y + o.height - 1) / 32)
    }));
    const start = things.find(t => t.type === "spawn" && t.name === "start");
    if (!start) { problem("no start spawn"); continue; }
    // Flood fill from the start: people and doors only need a free tile beside them.
    const seen = new Set(), queue = [[start.x, start.y]];
    while (queue.length) {
        const [x, y] = queue.pop(), key = y * map.width + x;
        if (x < 0 || y < 0 || x >= map.width || y >= map.height || walls[key] || seen.has(key)) continue;
        seen.add(key);
        queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
    const near = t => [[0, 0], [0, 1], [0, -1], [1, 0], [-1, 0]].some(([dx, dy]) => seen.has((t.y + dy) * map.width + t.x + dx));
    const known = vm.runInContext("({ monsters: Object.keys(MONSTERS), folk: Object.keys(TOWNSFOLK), sprites: Object.keys(SPRITES), zones: ZONES.map(z => z.id), shops: Object.keys(SHOPS), events: EVENT_WEIGHTS.map(e => e[0]) })", ctx);
    const verbs = { shop: known.shops, zone: known.zones, boss: known.monsters, talk: known.folk, inn: null, bounties: null, map: null, town: null };
    things.forEach(t => {
        if (t.type === "light") return;   // may hang over lava
        if (["spawn", "monster"].includes(t.type) ? !seen.has(t.y * map.width + t.x) : !near(t)) problem(`${t.type} ${t.name} cannot be reached`);
        if (t.monster && !known.monsters.includes(t.monster)) problem(`unknown monster ${t.monster}`);
        if (t.type === "npc" && !known.sprites.includes(t.sprite)) problem(`unknown sprite ${t.sprite}`);
        if (t.type === "event" && !known.events.includes(t.kind)) problem(`unknown event ${t.kind}`);
        if (t.action) {
            const [verb, id] = t.action.split(":");
            if (!(verb in verbs) || (verbs[verb] && !verbs[verb].includes(id))) problem(`unknown action ${t.action}`);
        }
    });
    pass(`map ${name}: ${things.length} things checked`);
}
// Every picture a sprite uses exists, and every monster has a sprite.
const sheets = vm.runInContext("JSON.stringify(Object.values(SPRITES).concat(Object.keys(ITEMS).filter(id => ITEMS[id].type === 'armor').flatMap(a => Object.values(HERO_WEAPONS).map(w => ({ anims: person(['body', ...OUTFITS[a]], w) })))).flatMap(s => Object.values(s.anims).flatMap(a => a.sheet.layers.map(l => l.src))))", ctx);
[...new Set(JSON.parse(sheets))].forEach(src => { if (!fs.existsSync(path.join(root, src))) fail("missing picture " + src); });
vm.runInContext("Object.keys(MONSTERS).filter(id => !SPRITES[id]).concat(Object.keys(ITEMS).filter(id => ITEMS[id].type === 'weapon' && !(id in HERO_WEAPONS)))", ctx).forEach(id => fail("no sprite for " + id));
if (failed) process.exit(1);
pass("every sprite has its pictures");

// 4. Play: every monster many times with a bot that uses every action, then every screen.
const play = `
function kit(level) {
    newPlayer();
    player.level = level; player.maxHealth = maxHealthForLevel(level); player.health = player.maxHealth; player.gold = 500;
    const tier = Math.max(...Object.keys(TIER_UNLOCK_LEVEL).filter(t => TIER_UNLOCK_LEVEL[t] <= level).map(Number));
    Object.keys(ITEMS).forEach(id => {
        const def = ITEMS[id];
        if (def.tier > tier) return;
        if (def.type === "consumable") addToBag(id, 3); else equipItem(addGear(id).uid);
    });
}

function fight(id, zone, choose) {
    startBattle(id, zone);
    let guard = 0;
    while (battle && guard++ < 500) {
        if (!intentInfo()) throw new Error("no intent shown against " + id);
        choose();
        drain();
    }
    if (battle) throw new Error("battle never ended against " + id);
    drain();
}

function randomBot() {
    const r = Math.random();
    const items = Object.keys(player.bag);
    if (battle.add && r < 0.3) switchTarget();
    if (battle.boss && battle.boss.charging) return playerTurn("defend");
    if (player.health < player.maxHealth * 0.4 && items.length) return playerTurn("item", items[Math.floor(Math.random() * items.length)]);
    const focusBefore = battle.focus, turnBefore = battle.turn;
    const pick = ["attack", "attack", "heavy", "bash", "wind", "execute", "defend", "run"][Math.floor(r * 8)];
    playerTurn(pick);
    if (battle && battle.turn === turnBefore) playerTurn("attack");   // skill refused (locked or no focus)
    if (battle && (battle.focus < 0 || battle.focus > FOCUS.max)) throw new Error("focus out of range: " + battle.focus);
}

const deaths = {};
for (let round = 0; round < 40; round++) {
    for (const zone of ZONES) {
        for (const id of [...zone.enemies.map(e => e.id), zone.boss]) {
            kit(Math.min(MAX_LEVEL, MONSTERS[id].level + (round % 3)));
            saveGame();
            const before = player.deaths;
            fight(id, zone.id, randomBot);
            if (player.deaths > before) { deaths[id] = (deaths[id] || 0) + 1; reloadAfterDeath(); }
        }
    }
}

// A careful player: kill the whelp, stun big hits, guard the Inferno, drink when low.
function carefulBot() {
    const b = battle;
    if (b.add && b.target !== "add") switchTarget();
    const type = b.intent.type;
    if (type === "inferno") return playerTurn("defend");
    if ((type === "crush" || type === "tail") && !b.stagger) return b.focus >= SKILLS.bash.cost && skillUnlocked("bash") && b.target !== "add" ? playerTurn("bash") : playerTurn("defend");
    if (player.health < player.maxHealth * 0.45) {
        if (player.bag.potion_l) return playerTurn("item", "potion_l");
        if (b.focus >= SKILLS.wind.cost) return playerTurn("wind");
    }
    if (b.focus >= SKILLS.execute.cost && targetHealthFraction() <= SKILLS.execute.executeBelow) return playerTurn("execute");
    if (b.focus >= FOCUS.max - 1) return playerTurn("heavy");
    playerTurn("attack");
}
const dragon = {};
for (const level of [15, 18, 22]) {
    let wins = 0;
    for (let i = 0; i < 150; i++) {
        newPlayer();
        player.level = level; player.maxHealth = maxHealthForLevel(level); player.health = player.maxHealth;
        ["dragonbane", "dragonscale", "titan_belt"].forEach(id => equipItem(addGear(id).uid));
        addToBag("potion_l", 8);
        saveGame();
        fight("dragon", "lair", carefulBot);
        if (player.bossesDefeated.dragon) wins++;
    }
    dragon["level " + level] = Math.round(wins / 1.5) + "%";
}

// Screens, shops, gear with rarities, repairs, save round trip.
startNewGame();
goStore(); ["blacksmith", "trinkets", "apothecary"].forEach(shopScreen);
buyItem("sword", "blacksmith"); buyItem("potion_s", "apothecary");
const dropped = addGear("dagger", "rare");
const view = gearView(dropped);
if (view.power <= ITEMS.dagger.power || view.name !== "Rare Dagger") throw new Error("rarity bonus not applied");
dropped.durability = 5;
const worn = gearSellValue(dropped), cost = repairCost(dropped);
player.gold = 1000; shopScreen("blacksmith"); repairAtSmith(dropped.uid, "blacksmith");
if (dropped.durability !== ITEMS.dagger.durability || player.gold !== 1000 - cost) throw new Error("repair failed");
if (gearSellValue(dropped) <= worn) throw new Error("repaired gear should sell for more than worn gear");
inventoryScreen(town); worldMap(); zoneScreen("cave"); easterEgg(); pickNumber(3); drain();
if (zoneUnlocked(ZONES[1])) throw new Error("forest should be locked for a new hero");
saveGame();
if (!loadGame()) throw new Error("save did not load");
const kept = player.gear.find(g => g.uid === dropped.uid);
if (!kept || kept.rarity !== "rare") throw new Error("rarity lost on save");
if (player.gear.find(g => g.id === "stick").durability !== Infinity) throw new Error("stick should stay unbreakable after loading");
localStorage.setItem(SAVE_KEY, JSON.stringify({ player: { equipment: { weapon: 99 }, gear: [{ uid: 1, id: "nope" }], bag: { junk: 2 }, health: 9999, level: 99 } }));
if (!loadGame() || player.level !== MAX_LEVEL || player.health > player.maxHealth || player.gear.length) throw new Error("corrupt save not repaired");

// Capture the action list so the test can "click" buttons.
let shown = [];
const realSetActions = setActions;
setActions = function (actions) { shown = actions; realSetActions(actions); };
const clickAll = open => {
    // Opens a screen once per enabled action and takes that action.
    open();
    const count = shown.length;
    for (let i = 0; i < count; i++) {
        open();
        if (shown[i] && !shown[i].disabled) shown[i].onClick();
        drain();
        if (battle) { battle = null; render(); }
    }
};

// A fallen boss offers town or staying, and goes to town by itself when nothing is chosen.
startNewGame();
startBattle("cave_troll", "cave"); defeatMonster(); drain();
if (battle || !shown.some(a => a.label === "Visit the Market")) throw new Error("an unanswered boss prompt should end in town");
bossFallenScreen("cave_troll", "cave");
shown.find(a => a.label === "Stay and continue").onClick(); drain();
if (!shown.some(a => a.label === "Explore")) throw new Error("staying after a boss should keep the hero in the zone");
bossFallenScreen("cave_troll", "cave");
shown.find(a => a.label === "Spend perk points").onClick(); drain();
if (shown.some(a => a.label === "Visit the Market")) throw new Error("spending perk points should stop the trip to town");

// The map opened from inside a zone leads back there.
worldMap("cave");
shown.find(a => a.label === "Close the map").onClick();
if (!shown.some(a => a.label === "Explore")) throw new Error("closing the map should return to the zone");

// Perks: one point per level, spent on stats.
startNewGame();
if (perkPoints() !== 0) throw new Error("a new hero should have no perk points");
player.level = 5; player.maxHealth = playerMaxHealth(); player.health = player.maxHealth;
if (perkPoints() !== 4) throw new Error("level 5 should grant 4 perk points");
const atk = playerAttack(), hp = player.maxHealth, def = playerDefense(), crit = playerCritChance();
PERK_ORDER.forEach(id => { if (!takePerk(id)) throw new Error("could not take perk " + id); });
if (playerAttack() !== atk + 2 || player.maxHealth !== hp + 12 || playerDefense() !== def + 1 || !(playerCritChance() > crit)) throw new Error("perks did not change stats");
if (takePerk("might")) throw new Error("took a perk with no points left");
heroScreen(town);
saveGame(); loadGame();
if (perkPoints() !== 0 || player.maxHealth !== hp + 12) throw new Error("perks lost on save");

// Bounties: accept, progress by kills, collect.
bountyBoard();
if (player.quests.board.length !== QUESTS.offers) throw new Error("bounty board not filled");
acceptBounty(0);
const bounty = player.quests.active[0];
for (let i = 0; i < bounty.need; i++) bountyProgress(bounty.target);
const goldBefore = player.gold;
bountyBoard(); collectBounty(0);
if (player.gold !== goldBefore + bounty.gold || player.quests.done !== 1) throw new Error("bounty reward not paid");

// Exploration events and the map: take every choice of every event.
player.gold = 5000;
const runEvents = kinds => kinds.forEach(kind => ZONES.forEach(zone => {
    for (let n = 0; n < 4; n++) {
        player.health = Math.max(40, Math.round(player.maxHealth / 2));
        clickAll(() => zoneEvent(zone, kind));
    }
}));
const safeKinds = EVENT_WEIGHTS.map(([kind]) => kind).filter(kind => kind !== "hideout");
const deathsBefore = player.deaths;
runEvents(safeKinds);
if (player.health <= 0 || player.deaths !== deathsBefore) throw new Error("an event other than the hideout killed the hero");
runEvents(["hideout"]);   // the gamble may kill; it only has to run without errors
drain();
worldMap();
for (let n = 0; n < 60; n++) { explore(ZONES[0]); if (battle) { battle = null; } }

// Achievements unlock once.
startNewGame(); player.kills = 1;
// The health achievements go by health at the end of the fight, not after the level-up heal.
for (const [health, close, untouched] of [[5, true, false], [60, false, false], [100, false, true]]) {
    newPlayer(); player.xp = xpToNext(1) - 1; player.health = health;
    startBattle("slime", "cave"); defeatMonster(); drain();
    if (player.level < 2) throw new Error("the achievement test should level up");
    if (Boolean(player.achievements.close_call) !== close || Boolean(player.achievements.flawless) !== untouched) throw new Error("wrong health achievements at " + health + " health");
}
newPlayer(); player.kills = 1;
if (!checkAchievements().some(a => a.id === "first_blood") || checkAchievements().length) throw new Error("achievement unlock is wrong");

// New Game+: elites appear, the new stock unlocks, and the Phoenix Feather revives once.
kit(20);
if (itemUnlocked(ITEMS.starfall)) throw new Error("New Game+ stock should be locked in a first run");
player.ngPlus = 1;
if (!itemUnlocked(ITEMS.starfall)) throw new Error("New Game+ stock should unlock");
let elites = 0;
for (let n = 0; n < 200; n++) { startBattle("drake", "lair"); if (battle.elite) elites++; battle = null; }
if (elites < 10 || elites > 90) throw new Error("elite rate looks wrong: " + elites + " of 200");
equipItem(addGear("phoenix_feather").uid);
startBattle("slime", "cave");
player.health = 0; lose();
if (!battle || player.health <= 0 || player.deaths !== 0) throw new Error("Phoenix Feather did not revive");
player.health = 0; lose(); drain();
if (battle || player.deaths !== 1) throw new Error("Phoenix Feather revived twice");
reloadAfterDeath();

titleScreen(); victoryScreen(); deathScreen();
JSON.stringify({ deaths, dragon });
`;

try {
    const result = JSON.parse(vm.runInContext(play, ctx, { filename: "playthrough" }));
    pass("760 random-bot fights across every monster finish without errors");
    pass("screens, shops, rarities, repairs and save/load behave");
    pass("perks, bounties, exploration events, achievements and New Game+ content behave");
    console.log("\nDragon win rate for a careful bot in the best gear with 8 Large Potions:");
    Object.entries(result.dragon).forEach(([level, rate]) => console.log(`      ${level}: ${rate}`));
} catch (error) {
    fail(`${error.name}: ${error.message}\n${(error.stack || "").split("\n").slice(1, 5).join("\n")}`);
}

process.exit(failed ? 1 : 0);
