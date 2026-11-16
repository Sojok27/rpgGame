// Shared type definitions for the game.

export type SlotType = "weapon" | "armor" | "accessory";
export type ItemType = SlotType | "consumable";
export type Passive = "gold" | "crit" | "dodge" | "xp" | "fireResist" | "lifesteal" | "damage";
export type StatusName = "poison" | "burn" | "stun" | "weakened" | "strength" | "fireward" | "defend";
export type DamageCause = "fire" | "poison" | "silent" | undefined;

export interface ItemDef {
    type: ItemType;
    name: string;
    price: number;
    tier: number;
    desc: string;
    // weapon
    power?: number;
    durability?: number;
    crit?: number;
    pierce?: number;
    bonusVs?: string;
    // armor
    defense?: number;
    fireResist?: number;
    // accessory
    passive?: Passive;
    value?: number;
    // consumable
    heal?: number;
    cure?: StatusName[];
    flee?: boolean;
    buff?: StatusName;
    turns?: number;
    combatOnly?: boolean;
}

export interface GearPiece {
    uid: number;
    id: string;
    durability: number | null;
}

/** An item definition merged with the owned piece; durability is null for gear that never wears. */
export type EquippedItem = Omit<ItemDef, "durability"> & GearPiece;

export interface Traits {
    poison?: number;
    burn?: number;
    stun?: number;
    double_strike?: number;
    lifesteal?: number;
    gold_steal?: number;
    reflect?: number;
    heal?: number;
}

export interface Drop {
    id: string;
    chance: number;
}

export interface MonsterDef {
    id: string;
    name: string;
    level: number;
    health: number;
    attack: number;
    defense: number;
    xp: number;
    gold: number;
    traits: Traits;
    drops: Drop[];
    boss?: boolean;
    final?: boolean;
    kind?: string;
}

export interface Zone {
    id: string;
    name: string;
    minLevel: number;
    desc: string;
    enemies: { id: string; weight: number }[];
    boss: string;
}

export interface Player {
    level: number;
    xp: number;
    health: number;
    maxHealth: number;
    gold: number;
    ngPlus: number;
    kills: number;
    deaths: number;
    bossesDefeated: Record<string, boolean>;
    gear: GearPiece[];
    bag: Record<string, number>;
    equipment: Record<SlotType, number | null>;
}

export interface Add {
    name: string;
    health: number;
    maxHealth: number;
    attack: number;
    defense: number;
    spriteId: string;
}

export interface BossState {
    phase: 1 | 2 | 3;
    summoned: boolean;
    healed: boolean;
    infernoIn: number;
    charging: boolean;
}

export interface Battle {
    monster: MonsterDef;
    monsterHealth: number;
    busy: boolean;
    turn: number;
    statuses: Partial<Record<StatusName, number>>;
    healsLeft: number;
    zoneId: string | null;
    target: "boss" | "add";
    add: Add | null;
    boss: BossState | null;
}

export type ActionKind = "danger" | "neutral" | "";

export interface Action {
    label: string;
    hint?: string;
    onClick: () => void;
    kind?: ActionKind;
    disabled?: boolean;
}

export interface ListTag {
    text: string;
    kind?: string;
}

export interface ListButton {
    label: string;
    kind?: string;
    disabled?: boolean;
    onClick: () => void;
}

export interface ListRow {
    title: string;
    tags?: ListTag[];
    desc?: string;
    buttons?: ListButton[];
    equipped?: boolean;
    locked?: boolean;
}

export interface ListSection {
    title: string;
    rows: ListRow[];
    empty?: string;
}
