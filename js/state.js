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
        perks: {},                                           // perk id -> points spent
        achievements: {},                                    // achievement id -> true
        quests: { active: [], board: [], done: 0 },          // bounties: {target, need, have, gold, xp}
        blessing: false,                                     // shrine blessing: next fight starts at full focus
        elitesKilled: 0,
        eventsUsed: {},                                      // "map:event" -> kill count when it was used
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
        player = sanitizePlayer({ ...newPlayerShape(), ...data.player });
        nextUid = Math.max(Number(data.nextUid) || 0, ...player.gear.map(g => g.uid + 1), 1);
        return true;
    } catch {
        return false;
    }
}

function deleteSave() {
    try { localStorage.removeItem(SAVE_KEY); } catch { /* storage unavailable */ }
}

function newPlayerShape() {
    return { deaths: 0, ngPlus: 0, kills: 0, bossesDefeated: {}, bag: {}, perks: {}, achievements: {}, quests: { active: [], board: [], done: 0 }, blessing: false, elitesKilled: 0, eventsUsed: {} };
}

/** Repairs a loaded save so that stale item ids or out-of-range numbers cannot crash the game. */
function sanitizePlayer(p) {
    const int = (value, fallback, min = 0) => Number.isFinite(value) ? Math.max(min, Math.floor(value)) : fallback;
    p.level = Math.min(MAX_LEVEL, int(p.level, 1, 1));
    p.xp = int(p.xp, 0);
    p.gold = int(p.gold, 0);
    p.ngPlus = int(p.ngPlus, 0);
    p.kills = int(p.kills, 0);
    p.deaths = int(p.deaths, 0);
    p.elitesKilled = int(p.elitesKilled, 0);
    p.blessing = Boolean(p.blessing);
    p.eventsUsed = Object.fromEntries(Object.entries(p.eventsUsed && typeof p.eventsUsed === "object" ? p.eventsUsed : {})
        .filter(([, kills]) => Number.isFinite(kills) && kills <= p.kills));
    // Perks: keep only known ones, and never more points than the hero's level allows.
    const perks = {};
    PERK_ORDER.forEach(id => { const n = int((p.perks || {})[id], 0); if (n > 0) perks[id] = n; });
    p.perks = Object.values(perks).reduce((a, b) => a + b, 0) <= p.level - 1 ? perks : {};
    if (!p.achievements || typeof p.achievements !== "object") p.achievements = {};
    const q = p.quests && typeof p.quests === "object" ? p.quests : {};
    const validQuest = quest => quest && MONSTERS[quest.target] && Number.isFinite(quest.need) && quest.need > 0;
    p.quests = {
        active: (Array.isArray(q.active) ? q.active : []).filter(validQuest).slice(0, QUESTS.maxActive),
        board: (Array.isArray(q.board) ? q.board : []).filter(validQuest).slice(0, QUESTS.offers),
        done: int(q.done, 0)
    };
    p.quests.active.concat(p.quests.board).forEach(quest => {
        quest.have = Math.min(quest.need, int(quest.have, 0));
        quest.gold = int(quest.gold, 0);
        quest.xp = int(quest.xp, 0);
    });
    p.maxHealth = maxHealthForLevel(p.level) + (p.perks.vigor || 0) * PERKS.vigor.value;
    p.health = Math.min(p.maxHealth, int(p.health, p.maxHealth, 1));
    if (!p.bossesDefeated || typeof p.bossesDefeated !== "object") p.bossesDefeated = {};

    p.gear = (Array.isArray(p.gear) ? p.gear : [])
        .filter(g => g && Number.isFinite(g.uid) && ITEMS[g.id] && SLOT_TYPES.includes(ITEMS[g.id].type));
    p.gear.forEach(g => {
        // JSON turns Infinity into null, so unbreakable gear gets its durability back from the item table.
        if (!Number.isFinite(g.durability)) g.durability = ITEMS[g.id].durability ?? null;
        if (!RARITIES[g.rarity]) delete g.rarity;
    });

    const bag = {};
    Object.entries(p.bag && typeof p.bag === "object" ? p.bag : {}).forEach(([id, qty]) => {
        if (ITEMS[id] && ITEMS[id].type === "consumable" && Number.isFinite(qty) && qty >= 1) bag[id] = Math.floor(qty);
    });
    p.bag = bag;

    const equipment = {};
    SLOT_TYPES.forEach(slot => {
        const piece = p.gear.find(g => g.uid === (p.equipment || {})[slot]);
        equipment[slot] = piece && ITEMS[piece.id].type === slot ? piece.uid : null;
    });
    p.equipment = equipment;
    return p;
}

// ---- Items ----

function itemDef(id) {
    return ITEMS[id];
}

function addGear(id, rarity = null) {
    const def = itemDef(id);
    const piece = { uid: nextUid++, id, durability: def.durability ?? null };
    if (RARITIES[rarity]) piece.rarity = rarity;
    player.gear.push(piece);
    return piece;
}

/** An owned piece merged with its item definition, with rarity bonuses applied. */
function gearView(piece) {
    const def = itemDef(piece.id);
    const view = { ...def, ...piece, baseName: def.name, maxDurability: def.durability ?? null };
    const rarity = RARITIES[piece.rarity];
    if (rarity) {
        // A rarity is always worth at least one point, even on small numbers.
        if (def.power) view.power = Math.max(def.power + 1, Math.round(def.power * (1 + rarity.bonus)));
        if (def.defense) view.defense = Math.max(def.defense + 1, Math.round(def.defense * (1 + rarity.bonus)));
        view.name = `${rarity.name} ${def.name}`;
        view.price = Math.round(def.price * (1 + rarity.bonus));
    }
    return view;
}

function gearByUid(uid) {
    return player.gear.find(g => g.uid === uid) || null;
}

function ownsGear(id) {
    return player.gear.some(g => g.id === id);
}

function equipped(slot) {
    const piece = gearByUid(player.equipment[slot]);
    return piece ? gearView(piece) : null;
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

/** Worn weapons sell for less: the price scales with the uses they have left. */
function gearSellValue(piece) {
    const view = gearView(piece);
    const base = Math.floor(view.price * SELL_RATIO);
    if (Number.isFinite(view.maxDurability) && Number.isFinite(piece.durability)) {
        return Math.floor(base * Math.max(0, piece.durability) / view.maxDurability);
    }
    return base;
}

/** Gold the blacksmith charges to restore a weapon to full durability (0 when nothing to fix). */
function repairCost(piece) {
    const view = gearView(piece);
    if (!Number.isFinite(view.maxDurability) || !Number.isFinite(piece.durability) || piece.durability >= view.maxDurability) return 0;
    const missing = 1 - Math.max(0, piece.durability) / view.maxDurability;
    return Math.max(1, Math.round(view.price * REPAIR_RATIO * missing));
}

function repairGear(uid) {
    const piece = gearByUid(uid);
    if (!piece) return false;
    const cost = repairCost(piece);
    if (!cost || player.gold < cost) return false;
    changeGold(-cost);
    piece.durability = itemDef(piece.id).durability;
    return cost;
}

function skillUnlocked(id) {
    return player.level >= SKILLS[id].level;
}

function pickWeighted(odds) {
    let roll = Math.random() * odds.reduce((sum, [, weight]) => sum + weight, 0);
    for (const [value, weight] of odds) {
        roll -= weight;
        if (roll <= 0) return value;
    }
    return odds[odds.length - 1][0];
}

/** Maybe adds a weapon or armor with a rarity to the player's pack. Returns its view, or null. */
/** A random weapon or armor id suited to an enemy or zone of the given level, or null. */
function pickGearId(level) {
    const pool = Object.entries(ITEMS).filter(([, def]) =>
        (def.type === "weapon" || def.type === "armor") && def.price > 0 &&
        (TIER_UNLOCK_LEVEL[def.tier] ?? Infinity) <= level && (!def.ngOnly || player.ngPlus > 0));
    if (!pool.length) return null;
    // Loot comes from the best two tiers this level can reach.
    const top = Math.max(...pool.map(([, def]) => def.tier));
    const candidates = pool.filter(([, def]) => def.tier >= top - 1);
    return candidates[Math.floor(Math.random() * candidates.length)][0];
}

function rollGearDrop(monster, rematch = false, guaranteed = false) {
    const chance = guaranteed ? 1 : monster.boss ? (rematch ? GEAR_DROP.bossRematch : GEAR_DROP.bossFirst) : GEAR_DROP.chance;
    if (Math.random() >= chance) return null;
    const id = pickGearId(monster.level);
    if (!id) return null;
    return gearView(addGear(id, pickWeighted(monster.boss ? GEAR_DROP.bossOdds : GEAR_DROP.odds)));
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
    return weaponPower() + 4 + player.level * 2 + perkCount("might") * PERKS.might.value;
}

function playerDefense() {
    const armor = equipped("armor");
    return (armor ? armor.defense : 0) + Math.floor(player.level / 2) + perkCount("guard") * PERKS.guard.value;
}

function playerCritChance() {
    return 0.05 + passiveValue("crit") + perkCount("precision") * PERKS.precision.value;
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
        .map(([id, def]) => ({ id, ...def, unlocked: itemUnlocked(def), lockReason: itemLockReason(def), owned: type !== "consumable" && ownsGear(id) }));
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
        player.maxHealth = playerMaxHealth();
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

/** Why a zone is closed, or "" when it is open. Each zone needs the level and the previous zone's boss. */
function zoneLockReason(zone) {
    if (player.level < zone.minLevel) return `Requires level ${zone.minLevel}`;
    const previous = ZONES[ZONES.indexOf(zone) - 1];
    if (previous && !player.bossesDefeated[previous.boss]) return `Defeat ${MONSTERS[previous.boss].name} first`;
    return "";
}

function zoneUnlocked(zone) {
    return zoneLockReason(zone) === "";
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

// ---- Perks ----

function perkCount(id) {
    return (player.perks && player.perks[id]) || 0;
}

function perkPoints() {
    return Math.max(0, player.level - 1 - PERK_ORDER.reduce((sum, id) => sum + perkCount(id), 0));
}

function playerMaxHealth() {
    return maxHealthForLevel(player.level) + perkCount("vigor") * PERKS.vigor.value;
}

function takePerk(id) {
    if (!PERKS[id] || perkPoints() <= 0) return false;
    player.perks[id] = perkCount(id) + 1;
    if (id === "vigor") {
        player.maxHealth = playerMaxHealth();
        player.health = Math.min(player.maxHealth, player.health + PERKS.vigor.value);
    }
    return true;
}

// ---- Store locks ----

function itemUnlocked(def) {
    return itemLockReason(def) === "";
}

function itemLockReason(def) {
    if (def.ngOnly && !(player.ngPlus > 0)) return "Unlocks in New Game+";
    if (!storeTierUnlocked(def.tier)) return `Unlocks at level ${TIER_UNLOCK_LEVEL[def.tier]}`;
    return "";
}

// ---- Bounties ----

function makeBounty(taken) {
    const zones = ZONES.filter(zoneUnlocked).slice(-2);
    const targets = zones.flatMap(z => z.enemies.map(e => e.id)).filter(id => !taken.includes(id));
    if (!targets.length) return null;
    const target = targets[Math.floor(Math.random() * targets.length)];
    const need = 2 + Math.floor(Math.random() * 3);
    const m = MONSTERS[target];
    return { target, need, have: 0, gold: Math.round(m.gold * need * QUESTS.goldRatio), xp: Math.round(m.xp * need * QUESTS.xpRatio) };
}

/** Tops the board back up to its full number of offers. */
function refreshBoard() {
    const q = player.quests;
    let guard = 0;
    while (q.board.length < QUESTS.offers && guard++ < 20) {
        const offer = makeBounty(q.active.concat(q.board).map(b => b.target));
        if (!offer) break;
        q.board.push(offer);
    }
}

function acceptBounty(index) {
    const q = player.quests;
    if (q.active.length >= QUESTS.maxActive || !q.board[index]) return false;
    q.active.push(q.board.splice(index, 1)[0]);
    return true;
}

/** Counts a kill toward active bounties. Returns a log line per bounty that moved. */
function bountyProgress(monsterId) {
    return player.quests.active.filter(b => b.target === monsterId && b.have < b.need).map(b => {
        b.have++;
        return `Bounty: ${b.have} / ${b.need} ${MONSTERS[b.target].name}${b.have >= b.need ? " — done! Collect at the board in town." : ""}`;
    });
}

function claimBounty(index) {
    const q = player.quests;
    const bounty = q.active[index];
    if (!bounty || bounty.have < bounty.need) return null;
    q.active.splice(index, 1);
    q.done++;
    changeGold(bounty.gold);
    return { bounty, levels: gainXp(bounty.xp) };
}

// ---- Events on walkable maps ----

/** Chests, shrines and the like refill once the hero has won enough fights since using them. */
function eventReady(key) {
    const usedAt = player.eventsUsed[key];
    return usedAt === undefined || player.kills - usedAt >= EVENT_REFILL_KILLS;
}

function markEventUsed(key) {
    player.eventsUsed[key] = player.kills;
}

// ---- Achievements ----

const ACHIEVEMENT_CHECKS = {
    first_blood: () => player.kills >= 1,
    hunter: () => player.kills >= 50,
    troll_slayer: ctx => ctx.killed === "cave_troll",
    witch_slayer: ctx => ctx.killed === "forest_witch",
    overseer_slayer: ctx => ctx.killed === "mine_overseer",
    wyvern_slayer: ctx => ctx.killed === "wyvern",
    dragonslayer: ctx => ctx.killed === "dragon",
    flawless: ctx => Boolean(ctx.killed) && ctx.healthLeft >= 1,
    close_call: ctx => Boolean(ctx.killed) && ctx.healthLeft > 0 && ctx.healthLeft <= 0.1,
    veteran: () => player.level >= 10,
    legend: () => player.level >= 20,
    hoarder: () => player.gold >= 1000,
    treasure: () => player.gear.some(g => g.rarity === "epic"),
    bounty_hunter: () => player.quests.done >= 5,
    again: () => player.ngPlus >= 1,
    elite_killer: () => player.elitesKilled >= 1
};

/** Unlocks whatever has just been earned and returns those achievements. ctx: { killed?: monsterId, healthLeft?: share of
 * health at the end of the fight }. */
function checkAchievements(ctx = {}) {
    return ACHIEVEMENTS.filter(a => {
        if (player.achievements[a.id] || !ACHIEVEMENT_CHECKS[a.id] || !ACHIEVEMENT_CHECKS[a.id](ctx)) return false;
        player.achievements[a.id] = true;
        return true;
    });
}
