// Mutable game state. `player` is the hero, `battle` is the current fight (or null).

let player = null;
let battle = null;
let nextUid = 1;

function newPlayer() {
    nextUid = 1;
    const p = {
        level: 1,
        xp: 0,                                               // progress toward the next level
        health: BASE_HEALTH,
        maxHealth: BASE_HEALTH,
        gold: 150,
        ngPlus: 0,
        kills: 0,
        deaths: 0,
        bossesDefeated: {},                                  // monster id -> true
        gear: [],                                            // owned equipment instances {uid, id, durability}
        bag: {},                                             // consumable id -> quantity
        equipment: { weapon: null, armor: null, accessory: null }   // slot -> uid
    };
    player = p;
    equipItem(addGear("stick").uid);
    equipItem(addGear("cloth").uid);
    return p;
}

// ---- Save / load ----

const SAVE_KEY = "dragons-reckoning-save-v1";

function hasSave() {
    try { return Boolean(localStorage.getItem(SAVE_KEY)); } catch { return false; }
}

function saveGame() {
    if (!player || battle) return false;   // never save mid-fight
    try {
        localStorage.setItem(SAVE_KEY, JSON.stringify({ player, nextUid, savedAt: Date.now() }));
        return true;
    } catch {
        return false;
    }
}

function loadGame() {
    try {
        const raw = localStorage.getItem(SAVE_KEY);
        if (!raw) return false;
        const data = JSON.parse(raw);
        if (!data.player || !data.player.equipment) return false;
        player = { ...newPlayerShape(), ...data.player };
        nextUid = data.nextUid || (Math.max(0, ...player.gear.map(g => g.uid)) + 1);
        return true;
    } catch {
        return false;
    }
}

function deleteSave() {
    try { localStorage.removeItem(SAVE_KEY); } catch { /* storage unavailable */ }
}

function newPlayerShape() {
    return { deaths: 0, ngPlus: 0, kills: 0, bossesDefeated: {}, bag: {} };
}

// ---- Items ----

function itemDef(id) {
    return ITEMS[id];
}

function addGear(id) {
    const def = itemDef(id);
    const piece = { uid: nextUid++, id, durability: def.durability ?? null };
    player.gear.push(piece);
    return piece;
}

function gearByUid(uid) {
    return player.gear.find(g => g.uid === uid) || null;
}

function ownsGear(id) {
    return player.gear.some(g => g.id === id);
}

function equipped(slot) {
    const piece = gearByUid(player.equipment[slot]);
    return piece ? { ...itemDef(piece.id), ...piece } : null;
}

function equipItem(uid) {
    const piece = gearByUid(uid);
    if (!piece) return false;
    player.equipment[itemDef(piece.id).type] = uid;
    return true;
}

function unequipItem(slot) {
    player.equipment[slot] = null;
}

function removeGear(uid) {
    const idx = player.gear.findIndex(g => g.uid === uid);
    if (idx === -1) return null;
    const [piece] = player.gear.splice(idx, 1);
    SLOT_TYPES.forEach(slot => {
        if (player.equipment[slot] === uid) player.equipment[slot] = null;
    });
    return piece;
}

function sellValue(id) {
    return Math.floor(itemDef(id).price * SELL_RATIO);
}

function addToBag(id, qty = 1) {
    player.bag[id] = (player.bag[id] || 0) + qty;
}

function takeFromBag(id, qty = 1) {
    if (!player.bag[id] || player.bag[id] < qty) return false;
    player.bag[id] -= qty;
    if (player.bag[id] === 0) delete player.bag[id];
    return true;
}

function bagEntries() {
    return Object.entries(player.bag).map(([id, qty]) => ({ ...itemDef(id), id, qty }));
}

// ---- Derived stats ----

function passiveValue(name) {
    let total = 0;
    SLOT_TYPES.forEach(slot => {
        const item = equipped(slot);
        if (!item) return;
        if (item.passive === name) total += item.value;
        if (name === "crit" && item.crit) total += item.crit;
        if (name === "fireResist" && item.fireResist) total += item.fireResist;
    });
    return total;
}

function weaponPower() {
    const weapon = equipped("weapon");
    return weapon ? weapon.power : 2;   // bare fists
}

function playerAttack() {
    return weaponPower() + 4 + player.level * 2;
}

function playerDefense() {
    const armor = equipped("armor");
    return (armor ? armor.defense : 0) + Math.floor(player.level / 2);
}

function playerCritChance() {
    return 0.05 + passiveValue("crit");
}

function playerDodgeChance() {
    return passiveValue("dodge");
}

function storeTierUnlocked(tier) {
    return tier === 0 || (TIER_UNLOCK_LEVEL[tier] ?? Infinity) <= player.level;
}

function storeStock(type) {
    return Object.entries(ITEMS)
        .filter(([, def]) => def.type === type && def.price > 0)
        .map(([id, def]) => ({ id, ...def, unlocked: storeTierUnlocked(def.tier), owned: type !== "consumable" && ownsGear(id) }));
}

// ---- Progression ----

function maxHealthForLevel(level) {
    return BASE_HEALTH + (level - 1) * HEALTH_PER_LEVEL;
}

/** Adds XP and returns the number of levels gained. */
function gainXp(amount) {
    player.xp += amount;
    let levelsGained = 0;
    while (player.level < MAX_LEVEL && player.xp >= xpToNext(player.level)) {
        player.xp -= xpToNext(player.level);
        player.level++;
        levelsGained++;
    }
    if (levelsGained > 0) {
        player.maxHealth = maxHealthForLevel(player.level);
        // Levelling up is a breather, not a full reset: restore half of max health.
        changeHealth(Math.floor(player.maxHealth / 2), "silent");
    }
    return levelsGained;
}

function rewardGold(base) {
    const variance = 0.85 + Math.random() * 0.3;
    return Math.max(1, Math.round(base * variance * (1 + passiveValue("gold"))));
}

function rewardXp(base) {
    return Math.max(1, Math.round(base * (1 + passiveValue("xp"))));
}

// ---- Zones ----

function zoneUnlocked(zone) {
    return player.level >= zone.minLevel;
}

function pickEncounter(zone) {
    const total = zone.enemies.reduce((sum, e) => sum + e.weight, 0);
    let roll = Math.random() * total;
    for (const entry of zone.enemies) {
        roll -= entry.weight;
        if (roll <= 0) return entry.id;
    }
    return zone.enemies[zone.enemies.length - 1].id;
}

/** A battle-ready copy of a monster with New Game+ and (for the Dragon) level scaling applied. */
function scaledMonster(def) {
    const ng = player.ngPlus || 0;
    let healthMult = Math.pow(NG_PLUS.health, ng);
    let attackMult = Math.pow(NG_PLUS.attack, ng);
    const rewardMult = Math.pow(NG_PLUS.reward, ng);
    if (def.final) {
        const lair = ZONES.find(z => z.boss === def.id);
        const over = Math.max(0, player.level - (lair ? lair.minLevel : def.level));
        healthMult *= 1 + over * DRAGON.levelScaling;
        attackMult *= 1 + over * DRAGON.levelScaling * 0.5;
    }
    return {
        ...def,
        traits: { ...def.traits },
        health: Math.round(def.health * healthMult),
        attack: Math.round(def.attack * attackMult),
        xp: Math.round(def.xp * rewardMult),
        gold: Math.round(def.gold * rewardMult)
    };
}

function rollDrops(monster) {
    const dropped = [];
    (monster.drops || []).forEach(drop => {
        if (Math.random() < drop.chance) {
            addToBag(drop.id);
            dropped.push(itemDef(drop.id).name);
        }
    });
    return dropped;
}

// ---- Vital changes ----

/** cause: undefined | "fire" | "poison" | "silent" (no effects, e.g. loading a save). */
function changeHealth(delta, cause) {
    const before = player.health;
    player.health = Math.max(0, Math.min(player.maxHealth, player.health + delta));
    const applied = player.health - before;
    if (applied !== 0 && typeof onHealthChanged === "function") onHealthChanged(applied, cause);
    return player.health;
}

function changeGold(delta) {
    player.gold = Math.max(0, player.gold + delta);
    return player.gold;
}
