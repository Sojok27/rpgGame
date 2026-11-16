// Mutable game state. `player` is the hero, `battle` is the current fight (or null).
// Other modules read these as live bindings and mutate them only through the functions here.

import { BASE_HEALTH, DRAGON, HEALTH_PER_LEVEL, ITEMS, MAX_LEVEL, NG_PLUS, SELL_RATIO, SLOT_TYPES, TIER_UNLOCK_LEVEL, ZONES, xpToNext } from "./data";
import type { Battle, DamageCause, EquippedItem, GearPiece, ItemDef, ItemType, MonsterDef, Passive, Player, SlotType, Zone } from "./types";

export let player: Player = blankPlayer();
export let battle: Battle | null = null;
let nextUid = 1;

type HealthListener = (delta: number, cause: DamageCause) => void;
let healthListener: HealthListener | null = null;

/** Registers the effects layer so it can react to health changes without state depending on it. */
export function onHealthChanged(listener: HealthListener): void {
    healthListener = listener;
}

export function setBattle(next: Battle | null): void {
    battle = next;
}

/** Returns the active battle; call only from code that runs during combat. */
export function currentBattle(): Battle {
    if (!battle) throw new Error("No battle in progress");
    return battle;
}

function blankPlayer(): Player {
    return {
        level: 1,
        xp: 0,
        health: BASE_HEALTH,
        maxHealth: BASE_HEALTH,
        gold: 150,
        ngPlus: 0,
        kills: 0,
        deaths: 0,
        bossesDefeated: {},
        gear: [],
        bag: {},
        equipment: { weapon: null, armor: null, accessory: null }
    };
}

export function newPlayer(): Player {
    nextUid = 1;
    player = blankPlayer();
    equipItem(addGear("stick").uid);
    equipItem(addGear("cloth").uid);
    return player;
}

// ---- Save / load ----

const SAVE_KEY = "dragons-reckoning-save-v1";

export function hasSave(): boolean {
    try { return Boolean(localStorage.getItem(SAVE_KEY)); } catch { return false; }
}

export function saveGame(): boolean {
    if (battle) return false;   // never save mid-fight
    try {
        localStorage.setItem(SAVE_KEY, JSON.stringify({ player, nextUid, savedAt: Date.now() }));
        return true;
    } catch {
        return false;
    }
}

export function loadGame(): boolean {
    try {
        const raw = localStorage.getItem(SAVE_KEY);
        if (!raw) return false;
        const data = JSON.parse(raw) as { player?: Partial<Player>; nextUid?: number };
        if (!data.player || !data.player.equipment) return false;
        player = { ...blankPlayer(), ...data.player } as Player;
        nextUid = data.nextUid || (Math.max(0, ...player.gear.map(g => g.uid)) + 1);
        return true;
    } catch {
        return false;
    }
}

export function deleteSave(): void {
    try { localStorage.removeItem(SAVE_KEY); } catch { /* storage unavailable */ }
}

// ---- Items ----

export function itemDef(id: string): ItemDef {
    const def = ITEMS[id];
    if (!def) throw new Error(`Unknown item: ${id}`);
    return def;
}

export function addGear(id: string): GearPiece {
    const def = itemDef(id);
    const piece: GearPiece = { uid: nextUid++, id, durability: def.durability ?? null };
    player.gear.push(piece);
    return piece;
}

export function gearByUid(uid: number | null): GearPiece | null {
    if (uid === null) return null;
    return player.gear.find(g => g.uid === uid) || null;
}

export function ownsGear(id: string): boolean {
    return player.gear.some(g => g.id === id);
}

export function equipped(slot: SlotType): EquippedItem | null {
    const piece = gearByUid(player.equipment[slot]);
    return piece ? { ...itemDef(piece.id), ...piece } : null;
}

export function equipItem(uid: number): boolean {
    const piece = gearByUid(uid);
    if (!piece) return false;
    const type = itemDef(piece.id).type;
    if (type === "consumable") return false;
    player.equipment[type] = uid;
    return true;
}

export function unequipItem(slot: SlotType): void {
    player.equipment[slot] = null;
}

export function removeGear(uid: number): GearPiece | null {
    const idx = player.gear.findIndex(g => g.uid === uid);
    if (idx === -1) return null;
    const [piece] = player.gear.splice(idx, 1);
    SLOT_TYPES.forEach(slot => {
        if (player.equipment[slot] === uid) player.equipment[slot] = null;
    });
    return piece;
}

export function sellValue(id: string): number {
    return Math.floor(itemDef(id).price * SELL_RATIO);
}

export function addToBag(id: string, qty = 1): void {
    player.bag[id] = (player.bag[id] || 0) + qty;
}

export function takeFromBag(id: string, qty = 1): boolean {
    const have = player.bag[id] || 0;
    if (have < qty) return false;
    player.bag[id] = have - qty;
    if (player.bag[id] === 0) delete player.bag[id];
    return true;
}

export interface BagEntry extends ItemDef {
    id: string;
    qty: number;
}

export function bagEntries(): BagEntry[] {
    return Object.entries(player.bag).map(([id, qty]) => ({ ...itemDef(id), id, qty }));
}

// ---- Derived stats ----

export function passiveValue(name: Passive): number {
    let total = 0;
    SLOT_TYPES.forEach(slot => {
        const item = equipped(slot);
        if (!item) return;
        if (item.passive === name) total += item.value ?? 0;
        if (name === "crit" && item.crit) total += item.crit;
        if (name === "fireResist" && item.fireResist) total += item.fireResist;
    });
    return total;
}

function weaponPower(): number {
    const weapon = equipped("weapon");
    return weapon ? weapon.power ?? 0 : 2;   // bare fists
}

export function playerAttack(): number {
    return weaponPower() + 4 + player.level * 2;
}

export function playerDefense(): number {
    const armor = equipped("armor");
    return (armor ? armor.defense ?? 0 : 0) + Math.floor(player.level / 2);
}

export function playerCritChance(): number {
    return 0.05 + passiveValue("crit");
}

export function playerDodgeChance(): number {
    return passiveValue("dodge");
}

export function storeTierUnlocked(tier: number): boolean {
    return tier === 0 || (TIER_UNLOCK_LEVEL[tier] ?? Infinity) <= player.level;
}

export interface StockItem extends ItemDef {
    id: string;
    unlocked: boolean;
    owned: boolean;
}

export function storeStock(type: ItemType): StockItem[] {
    return Object.entries(ITEMS)
        .filter(([, def]) => def.type === type && def.price > 0)
        .map(([id, def]) => ({ id, ...def, unlocked: storeTierUnlocked(def.tier), owned: type !== "consumable" && ownsGear(id) }));
}

// ---- Progression ----

export function maxHealthForLevel(level: number): number {
    return BASE_HEALTH + (level - 1) * HEALTH_PER_LEVEL;
}

/** Adds XP and returns the number of levels gained. */
export function gainXp(amount: number): number {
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

export function rewardGold(base: number): number {
    const variance = 0.85 + Math.random() * 0.3;
    return Math.max(1, Math.round(base * variance * (1 + passiveValue("gold"))));
}

export function rewardXp(base: number): number {
    return Math.max(1, Math.round(base * (1 + passiveValue("xp"))));
}

// ---- Zones ----

export function zoneUnlocked(zone: Zone): boolean {
    return player.level >= zone.minLevel;
}

export function pickEncounter(zone: Zone): string {
    const total = zone.enemies.reduce((sum, e) => sum + e.weight, 0);
    let roll = Math.random() * total;
    for (const entry of zone.enemies) {
        roll -= entry.weight;
        if (roll <= 0) return entry.id;
    }
    return zone.enemies[zone.enemies.length - 1].id;
}

/** A battle-ready copy of a monster with New Game+ and (for the Dragon) level scaling applied. */
export function scaledMonster(def: MonsterDef): MonsterDef {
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

export function rollDrops(monster: MonsterDef): string[] {
    const dropped: string[] = [];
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
export function changeHealth(delta: number, cause?: DamageCause): number {
    const before = player.health;
    player.health = Math.max(0, Math.min(player.maxHealth, player.health + delta));
    const applied = player.health - before;
    if (applied !== 0 && healthListener) healthListener(applied, cause);
    return player.health;
}

export function changeGold(delta: number): number {
    player.gold = Math.max(0, player.gold + delta);
    return player.gold;
}
