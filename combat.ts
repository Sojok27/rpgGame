// Turn-based combat loop.

import { DRAGON, MONSTERS, STATUS_LABELS, ZONES } from "./data";
import { sfx } from "./audio";
import { fx } from "./fx";
import {
    bagEntries, battle, changeGold, changeHealth, currentBattle, equipItem, equipped, gainXp, gearByUid, itemDef,
    passiveValue, player, playerAttack, playerCritChance, playerDefense, playerDodgeChance, removeGear, rewardGold,
    rewardXp, rollDrops, saveGame, scaledMonster, setBattle, takeFromBag
} from "./state";
import { clearLog, hideInventory, log, render, setActions, setActionsEnabled, setText } from "./ui";
import { deathScreen, easterEgg, town, victoryScreen, zoneScreen } from "./main";
import type { Action, Battle, StatusName } from "./types";

const ENEMY_TURN_DELAY = 900;
const HEAVY_MULTIPLIER = 1.8;
const CRIT_MULTIPLIER = 1.75;

type PlayerAction = "attack" | "heavy" | "defend" | "item" | "run";
type TargetKey = "boss" | "add";

export function startBattle(monsterId: string, zoneId: string | null = null): void {
    const monster = scaledMonster(MONSTERS[monsterId]);
    const next: Battle = {
        monster,
        monsterHealth: monster.health,
        busy: false,
        turn: 0,
        statuses: {},            // player statuses: name -> turns remaining
        healsLeft: monster.traits.heal || 0,
        zoneId,
        target: "boss",          // only the Dragon has an add
        add: null,
        boss: monster.final ? { phase: 1, summoned: false, healed: false, infernoIn: DRAGON.infernoEvery, charging: false } : null
    };
    setBattle(next);
    clearLog();
    hideInventory();
    if (monster.final) {
        setText("The Dragon unfurls from its hoard, scales like cooling iron, eyes like forge-light. Phase one: it comes at you on foot.");
        log("Watch its breath. When it draws deep, Defend or use a Fire Ward.", "gold");
    } else {
        setText(monster.boss ? `${monster.name} rises to meet you. There is no running from this.` : `A ${monster.name} blocks your path.`);
    }
    showBattleActions();
    render();
    fx.spriteEnter();
    sfx.play(monster.boss ? "roar" : "summon");
}

function weaponName(): string {
    const weapon = equipped("weapon");
    return weapon ? weapon.name : "bare fists";
}

function showBattleActions(): void {
    const b = currentBattle();
    const boss = Boolean(b.monster.boss);
    const weapon = equipped("weapon");
    const fragile = Boolean(weapon && weapon.durability !== null && weapon.durability !== Infinity && weapon.durability <= 2);
    const targetName = currentTargetName();
    const bagCount = bagEntries().reduce((n, e) => n + e.qty, 0);
    const actions: Action[] = [
        { label: `Attack ${b.add ? targetName : ""}`.trim(), hint: `${Math.round(playerHitChance() * 100)}% to hit · ${Math.round(playerCritChance() * 100)}% crit`, onClick: () => playerTurn("attack"), kind: "danger" },
        { label: "Heavy Strike", hint: `${Math.round(playerHitChance(true) * 100)}% to hit · ${HEAVY_MULTIPLIER}x damage · wears weapon twice${fragile ? " (weapon too worn)" : ""}`, onClick: () => playerTurn("heavy"), kind: "danger", disabled: fragile },
        { label: "Defend", hint: `Halve incoming damage, recover ${defendHeal()} health, shrug off stuns`, onClick: () => playerTurn("defend") },
        { label: "Use Item", hint: bagCount ? `${bagCount} items in bag` : "Bag is empty", onClick: showItemActions, disabled: !bagCount },
        { label: "Flee", hint: boss ? "Bosses cannot be escaped" : `${Math.round(fleeChance() * 100)}% chance to escape`, onClick: () => playerTurn("run"), kind: "neutral", disabled: boss }
    ];
    if (b.add) {
        const other = b.target === "boss" ? b.add.name : b.monster.name;
        actions.splice(2, 0, { label: `Switch target to ${other}`, hint: "Free action", onClick: switchTarget, kind: "neutral" });
    }
    setActions(actions);
}

function currentTargetName(): string {
    const b = currentBattle();
    return b.target === "add" && b.add ? b.add.name : b.monster.name;
}

function switchTarget(): void {
    if (!battle || battle.busy || !battle.add) return;
    battle.target = battle.target === "boss" ? "add" : "boss";
    log(`You turn to face the ${currentTargetName()}.`, "player");
    showBattleActions();
    render();
}

function showItemActions(): void {
    if (!battle || battle.busy) return;
    const b = battle;
    const items: Action[] = bagEntries().map(item => ({
        label: `${item.name} (x${item.qty})`,
        hint: item.desc,
        disabled: Boolean(item.flee && b.monster.boss) || Boolean(item.heal && player.health >= player.maxHealth),
        onClick: () => playerTurn("item", item.id)
    }));
    setActions([...items, { label: "Back", onClick: showBattleActions, kind: "neutral" }]);
}

function defendHeal(): number {
    return Math.max(5, Math.round(player.maxHealth * 0.06));
}

function fleeChance(): number {
    return Math.min(0.9, 0.5 + playerDodgeChance() + Math.max(0, (player.level - currentBattle().monster.level) * 0.05));
}

function playerHitChance(heavy = false): number {
    // The original gave a guaranteed hit when desperate; keep that feel.
    if (player.health < player.maxHealth * 0.2) return 1;
    const b = currentBattle();
    let chance = heavy ? 0.65 : 0.85;
    if (b.boss && b.boss.phase === 2 && b.target === "boss") chance *= DRAGON.airborneHitPenalty;
    return chance;
}

function variance(low = 0.85, high = 1.15): number {
    return low + Math.random() * (high - low);
}

/** Damage the player deals, after enemy armor. */
function playerDamage(heavy = false): { damage: number; crit: boolean } {
    const b = currentBattle();
    const weapon = equipped("weapon");
    let raw = playerAttack() * variance();
    if (heavy) raw *= HEAVY_MULTIPLIER;
    if (weapon && weapon.bonusVs && b.monster.kind === weapon.bonusVs) raw *= 1.5;
    raw *= 1 + passiveValue("damage");
    if (hasStatus("strength")) raw *= 1.5;
    if (hasStatus("weakened")) raw *= 0.7;
    const crit = Math.random() < playerCritChance() + (heavy ? 0.1 : 0);
    if (crit) raw *= CRIT_MULTIPLIER;
    const target = b.target === "add" && b.add ? b.add : b.monster;
    let armor = target.defense || 0;
    if (weapon && weapon.pierce) armor *= 1 - weapon.pierce;
    return { damage: Math.max(1, Math.round(raw - armor)), crit };
}

/** Damage the monster deals, after player armor and Defend. Never negative, never zero. */
function monsterDamage(multiplier = 1): number {
    let raw = currentBattle().monster.attack * variance(0.8, 1.2) * multiplier;
    if (hasStatus("defend")) raw *= 0.5;
    return Math.max(1, Math.round(raw - playerDefense()));
}

function fireDamage(amount: number): number {
    if (hasStatus("fireward")) return 0;
    return Math.max(0, Math.round(amount * (1 - Math.min(0.9, passiveValue("fireResist")))));
}

// ---- Statuses ----

function hasStatus(name: StatusName): boolean {
    return (currentBattle().statuses[name] || 0) > 0;
}

function addStatus(name: StatusName, turns: number): void {
    const statuses = currentBattle().statuses;
    statuses[name] = Math.max(statuses[name] || 0, turns);
}

function clearStatus(name: StatusName): void {
    delete currentBattle().statuses[name];
}

/** Ticks damage-over-time at the start of the player's turn. Returns false if the player died. */
function tickStatuses(): boolean {
    const b = currentBattle();
    if (hasStatus("poison")) {
        const dmg = Math.max(2, Math.round(player.maxHealth * 0.05));
        changeHealth(-dmg, "poison");
        log(`Poison burns in your veins for ${dmg}.`, "bad");
    }
    if (hasStatus("burn")) {
        const dmg = fireDamage(Math.max(3, Math.round(player.maxHealth * 0.07)));
        if (dmg > 0) {
            changeHealth(-dmg, "fire");
            log(`You are burning! ${dmg} damage.`, "bad");
        }
    }
    (Object.keys(b.statuses) as StatusName[]).forEach(name => {
        if (name === "stun") return;   // stun is consumed when it skips a turn
        const remaining = (b.statuses[name] ?? 0) - 1;
        if (remaining <= 0) {
            delete b.statuses[name];
            if (name !== "defend") log(`${STATUS_LABELS[name] || name} wears off.`, "");
        } else {
            b.statuses[name] = remaining;
        }
    });
    render();
    return player.health > 0;
}

// ---- Turn flow ----

function playerTurn(action: PlayerAction, itemId?: string): void {
    if (!battle || battle.busy) return;   // guards against stacked clicks
    const b = battle;
    b.busy = true;
    b.turn++;
    setActionsEnabled(false);
    clearStatus("defend");
    log(`— Turn ${b.turn} —`, "");

    if (hasStatus("stun") && action !== "defend") {
        clearStatus("stun");
        log("You are stunned and lose your turn!", "bad");
        return finishPlayerTurn();
    }
    clearStatus("stun");

    switch (action) {
        case "run": {
            if (b.monster.boss) {
                log("There is nowhere to run.", "bad");
                break;
            }
            if (Math.random() < fleeChance()) {
                const escapedFrom = b.monster.name;
                log("You slip away and run back to town.", "good");
                sfx.play("flee");
                endBattle();
                town();
                setText(`You escaped the ${escapedFrom} with your life.`);
                return;
            }
            log(`You try to flee, but the ${b.monster.name} cuts you off!`, "bad");
            break;
        }
        case "defend": {
            addStatus("defend", 1);
            sfx.play("defend");
            const before = player.health;
            changeHealth(defendHeal());
            log(`You brace behind your guard${player.health > before ? ` and recover ${player.health - before} health` : ""}.`, "player");
            render();
            break;
        }
        case "item": {
            if (useItemInCombat(itemId) === "fled") return;
            break;
        }
        case "attack":
        case "heavy": {
            const heavy = action === "heavy";
            const name = weaponName();
            const hittingAdd = b.target === "add" && b.add;
            const targetKey: TargetKey = hittingAdd ? "add" : "boss";
            if (Math.random() < playerHitChance(heavy)) {
                const { damage, crit } = playerDamage(heavy);
                fx.spriteHit(targetKey, crit);
                fx.float(String(damage), crit ? "crit" : "dmg", fx.sprites[targetKey]());
                if (crit) fx.flash("white");
                sfx.play(crit ? "crit" : heavy ? "heavy" : "slash");
                setTimeout(() => sfx.play("monsterHit"), 60);
                if (hittingAdd && b.add) {
                    b.add.health -= damage;
                    log(`${crit ? "CRITICAL! " : ""}You ${heavy ? "slam" : "hit"} the ${b.add.name} for ${damage}.`, crit ? "good" : "player");
                    if (b.add.health <= 0) {
                        log(`The ${b.add.name} crashes to the ground, dead.`, "good");
                        fx.spriteDeath("add");
                        sfx.play("monsterDeath");
                        b.add = null;
                        b.target = "boss";
                    }
                } else {
                    b.monsterHealth -= damage;
                    log(`${crit ? "CRITICAL! " : ""}You ${heavy ? "slam" : "hit"} the ${b.monster.name} with your ${name} for ${damage}.`, crit ? "good" : "player");
                    applyReflect(damage);
                }
                applyLifestealToPlayer(damage);
            } else {
                fx.spriteMiss(targetKey);
                fx.float("MISS", "miss", fx.sprites[targetKey]());
                sfx.play("miss");
                log(`You ${heavy ? "wind up a heavy blow" : "swing"} and miss${b.boss && b.boss.phase === 2 && !hittingAdd ? " — it is too high up" : ""}.`, "player");
            }
            wearWeapon(heavy ? 2 : 1);
            render();
            if (player.health <= 0) return lose();
            if (b.monsterHealth <= 0) return b.monster.final ? winGame() : defeatMonster();
            break;
        }
    }

    finishPlayerTurn();
}

/** Returns "fled" when the item ended the battle. */
function useItemInCombat(itemId?: string): "fled" | undefined {
    const b = currentBattle();
    const def = itemId ? itemDef(itemId) : null;
    if (!def || !itemId || !takeFromBag(itemId)) {
        log("You fumble in your bag and find nothing useful.", "bad");
        return;
    }
    if (def.heal) {
        const before = player.health;
        changeHealth(def.heal);
        log(`You drink a ${def.name} and recover ${player.health - before} health.`, "good");
    }
    if (def.cure) {
        const cured = def.cure.filter(hasStatus);
        def.cure.forEach(clearStatus);
        sfx.play("heal");
        log(cured.length ? `The ${def.name} cures your ${cured.map(c => STATUS_LABELS[c].toLowerCase()).join(" and ")}.` : `You take the ${def.name}. Nothing to cure, but it tastes awful.`, "good");
    }
    if (def.buff) {
        const turns = def.turns ?? 1;
        addStatus(def.buff, turns + 1);   // +1 because the tick at end of this round consumes one
        if (def.buff === "fireward") clearStatus("burn");
        sfx.play(def.buff === "fireward" ? "defend" : "levelup");
        fx.flash(def.buff === "fireward" ? "poison" : "gold");
        log(`You use the ${def.name}. ${STATUS_LABELS[def.buff]} for ${turns} turns.`, "good");
    }
    if (def.flee) {
        sfx.play("flee");
        if (b.monster.boss) {
            log("The smoke clears. The boss is still there, and it is not amused.", "bad");
        } else {
            log("You vanish in a cloud of smoke and make it back to town.", "good");
            endBattle();
            town();
            setText("The smoke bomb worked. You live to fight another day.");
            return "fled";
        }
    }
    render();
    return;
}

function finishPlayerTurn(): void {
    setTimeout(enemyTurn, ENEMY_TURN_DELAY);
}

function applyReflect(damage: number): void {
    const b = currentBattle();
    const reflect = b.monster.traits.reflect;
    if (!reflect) return;
    const back = Math.max(1, Math.round(damage * reflect));
    changeHealth(-back);
    log(`The ${b.monster.name}'s hide reflects ${back} damage back at you.`, "bad");
}

function applyLifestealToPlayer(damage: number): void {
    const steal = passiveValue("lifesteal");
    if (!steal || player.health >= player.maxHealth) return;
    const before = player.health;
    changeHealth(Math.round(damage * steal), "silent");
    if (player.health > before) {
        fx.playerHealed(player.health - before);
        log(`Your Vampire Fang drinks ${player.health - before} health.`, "good");
    }
}

function monsterHeals(amount: number, target: TargetKey = "boss"): void {
    fx.spriteHeal(target);
    fx.float("+" + amount, "heal", fx.sprites[target]());
    sfx.play("heal");
}

function enemyTurn(): void {
    if (!battle) return;
    const b = battle;
    const m = b.monster;
    if (m.final) return dragonTurn();

    // Self-heal takes the whole turn.
    if (b.healsLeft > 0 && b.monsterHealth < m.health * 0.5) {
        b.healsLeft--;
        const heal = Math.round(m.health * 0.2);
        b.monsterHealth = Math.min(m.health, b.monsterHealth + heal);
        monsterHeals(heal);
        log(`The ${m.name} chants and heals ${heal} health.`, "enemy");
        return endEnemyTurn();
    }

    const strikes = m.traits.double_strike && Math.random() < m.traits.double_strike ? 2 : 1;
    if (strikes === 2) log(`The ${m.name} attacks twice!`, "enemy");

    for (let i = 0; i < strikes; i++) {
        fx.spriteAttack("boss");
        if (Math.random() < playerDodgeChance()) {
            playerDodges();
            log(`You dodge the ${m.name}'s attack.`, "good");
            continue;
        }
        const damage = monsterDamage();
        changeHealth(-damage);
        log(`The ${m.name} hits you for ${damage}.`, "enemy");
        applyEnemyTraits(damage);
        if (player.health <= 0) break;
    }

    render();
    if (player.health <= 0) return lose();
    endEnemyTurn();
}

function playerDodges(): void {
    fx.float("DODGE", "miss", fx.sprites.player());
    sfx.play("miss");
}

function applyEnemyTraits(damage: number): void {
    const b = currentBattle();
    const m = b.monster;
    const t = m.traits;
    if (t.lifesteal) {
        const heal = Math.round(damage * t.lifesteal);
        b.monsterHealth = Math.min(m.health, b.monsterHealth + heal);
        monsterHeals(heal);
        log(`The ${m.name} feeds on the wound and recovers ${heal}.`, "enemy");
    }
    if (t.gold_steal && Math.random() < t.gold_steal && player.gold > 0) {
        const stolen = Math.max(1, Math.round(player.gold * 0.1));
        changeGold(-stolen);
        fx.gold(-stolen);
        sfx.play("coin");
        log(`The ${m.name} snatches ${stolen} gold from your purse!`, "bad");
    }
    if (t.poison && Math.random() < t.poison && !hasStatus("poison")) {
        addStatus("poison", 3);
        sfx.play("poison");
        fx.flash("poison");
        log("You are poisoned!", "bad");
    }
    if (t.burn && Math.random() < t.burn && !hasStatus("fireward")) {
        addStatus("burn", 2);
        sfx.play("fire");
        fx.flash("fire");
        log("You catch fire!", "bad");
    }
    if (t.stun && Math.random() < t.stun && !hasStatus("stun") && !hasStatus("defend")) {
        addStatus("stun", 1);
        sfx.play("stun");
        log("A chill locks your limbs. You are stunned!", "bad");
    }
}

// ---- The Dragon ----

function dragonPhase(): 1 | 2 | 3 {
    const b = currentBattle();
    const frac = b.monsterHealth / b.monster.health;
    if (frac <= DRAGON.phase3At) return 3;
    if (frac <= DRAGON.phase2At) return 2;
    return 1;
}

function dragonHit(multiplier: number, label: string): number {
    fx.spriteAttack("boss");
    if (Math.random() < playerDodgeChance()) {
        playerDodges();
        log(`You dodge the Dragon's ${label}.`, "good");
        return 0;
    }
    const damage = monsterDamage(multiplier);
    changeHealth(-damage);
    log(`The Dragon's ${label} hits you for ${damage}.`, "enemy");
    return damage;
}

function dragonFire(amount: number, label: string, burnTurns: number): void {
    fx.spriteAttack("boss");
    let damage = fireDamage(amount);
    if (hasStatus("defend")) damage = Math.round(damage * 0.5);
    if (damage <= 0) {
        fx.flash("poison");
        sfx.play("defend");
        log(`The Dragon's ${label} washes over your Fire Ward harmlessly.`, "good");
        return;
    }
    changeHealth(-damage, "fire");
    log(`The Dragon's ${label} sears you for ${damage}.`, "enemy");
    if (burnTurns && !hasStatus("fireward") && !hasStatus("burn")) {
        addStatus("burn", burnTurns);
        log("You catch fire!", "bad");
    }
}

function dragonTurn(): void {
    const battleState = currentBattle();
    const b = battleState.boss;
    const m = battleState.monster;
    if (!b) return endEnemyTurn();
    // Phases never regress, even after the enrage heal pushes its health back up.
    const newPhase = Math.max(b.phase, dragonPhase()) as 1 | 2 | 3;

    if (newPhase !== b.phase) {
        b.phase = newPhase;
        if (newPhase === 2) {
            fx.spriteState("airborne", true);
            fx.shake("light");
            sfx.play("roar");
            log("The Dragon roars and takes to the air! Your attacks against it are harder to land.", "bad");
            setText("Phase two: the Dragon circles above you. Kill what it sends down, and strike when it dives.");
            return endEnemyTurn();   // transition costs it the turn
        }
        if (newPhase === 3) {
            fx.spriteState("airborne", false);
            fx.spriteState("enraged", true);
            fx.shake("heavy");
            fx.flash("red");
            sfx.play("roar");
            log("The Dragon slams to the ground, ENRAGED. Its blows hit half again as hard.", "bad");
            if (!b.healed) {
                b.healed = true;
                const heal = Math.round(m.health * DRAGON.enrageHeal);
                battleState.monsterHealth = Math.min(m.health, battleState.monsterHealth + heal);
                monsterHeals(heal);
                log(`Molten blood knits its wounds: it recovers ${heal} health.`, "enemy");
            }
            b.infernoIn = DRAGON.infernoEvery;
            b.charging = false;
            setText("Phase three: enraged. Every few turns it will draw breath for an Inferno. Defend or ward yourself when it does.");
            return endEnemyTurn();
        }
    }

    if (b.phase === 1) {
        if (Math.random() < 0.3) dragonFire(m.attack * DRAGON.fireBreath, "fire breath", 2);
        else dragonHit(1, "claws");
    } else if (b.phase === 2) {
        if (!battleState.add && !b.summoned) {
            b.summoned = true;
            const scale = battleState.monster.health / MONSTERS.dragon.health;
            battleState.add = {
                name: DRAGON.drake.name,
                health: Math.round(DRAGON.drake.health * scale),
                maxHealth: Math.round(DRAGON.drake.health * scale),
                attack: Math.round(DRAGON.drake.attack * scale),
                defense: DRAGON.drake.defense,
                spriteId: "drake_whelp"
            };
            sfx.play("summon");
            log(`The Dragon shrieks and a ${battleState.add.name} drops from the cliffs to fight beside it!`, "bad");
        } else {
            const roll = Math.random();
            if (roll < 0.4) {
                const damage = dragonHit(0.9, "tail sweep");
                if (damage > 0 && !hasStatus("defend") && !hasStatus("stun")) {
                    addStatus("stun", 1);
                    sfx.play("stun");
                    log("The sweep knocks you flat. You are stunned!", "bad");
                }
            } else if (roll < 0.7) {
                addStatus("weakened", 3);
                fx.shake("light");
                sfx.play("roar");
                log("The Dragon ROARS. Your arms feel like lead: damage reduced for 2 turns.", "bad");
            } else {
                dragonFire(m.attack * DRAGON.fireBreath, "fire breath", 2);
            }
        }
        if (battleState.add && player.health > 0) drakeTurn();
    } else {
        if (b.charging) {
            b.charging = false;
            b.infernoIn = DRAGON.infernoEvery;
            fx.spriteState("charging", false);
            fx.shake("heavy");
            dragonFire(player.maxHealth * DRAGON.infernoFraction, "INFERNO", 2);
        } else {
            b.infernoIn--;
            if (b.infernoIn <= 0) {
                b.charging = true;
                fx.spriteState("charging", true);
                sfx.play("charge");
                log("The Dragon draws a deep, rattling breath. INFERNO next turn! Defend or use a Fire Ward!", "gold");
                setText("It is charging an Inferno. Defend, or use a Fire Ward, or lose most of your health.");
            } else if (Math.random() < 0.35) {
                dragonFire(m.attack * DRAGON.fireBreath * DRAGON.enrageMultiplier, "fire breath", 2);
            } else {
                dragonHit(DRAGON.enrageMultiplier, "enraged claws");
            }
        }
        if (battleState.add && player.health > 0) drakeTurn();
    }

    render();
    if (player.health <= 0) return lose();
    endEnemyTurn();
}

function drakeTurn(): void {
    const add = currentBattle().add;
    if (!add) return;
    fx.spriteAttack("add");
    if (Math.random() < playerDodgeChance()) {
        playerDodges();
        log(`You dodge the ${add.name}'s bite.`, "good");
        return;
    }
    let raw = add.attack * variance(0.8, 1.2);
    if (hasStatus("defend")) raw *= 0.5;
    const damage = Math.max(1, Math.round(raw - playerDefense()));
    changeHealth(-damage);
    log(`The ${add.name} bites you for ${damage}.`, "enemy");
}

function endEnemyTurn(): void {
    if (!tickStatuses()) return lose();
    currentBattle().busy = false;
    showBattleActions();
    render();
}

function wearWeapon(amount: number): void {
    const piece = gearByUid(player.equipment.weapon);
    if (!piece || piece.durability === null || piece.durability === Infinity) return;
    piece.durability -= amount;
    if (piece.durability > 0) {
        if (piece.durability <= 3) log(`Your ${itemDef(piece.id).name} is about to break (${piece.durability} uses left).`, "bad");
        return;
    }
    const brokenName = itemDef(piece.id).name;
    removeGear(piece.uid);
    // Fall back to the best remaining weapon so you are never left swinging nothing.
    const fallback = player.gear
        .filter(g => itemDef(g.id).type === "weapon")
        .sort((a, b) => (itemDef(b.id).power ?? 0) - (itemDef(a.id).power ?? 0))[0];
    if (fallback) equipItem(fallback.uid);
    sfx.play("stun");
    fx.shake("light");
    log(`Your ${brokenName} shatters! You switch to your ${weaponName()}.`, "bad");
}

// ---- Battle end ----

function endBattle(): void {
    setBattle(null);
    render();
}

function defeatMonster(): void {
    const b = currentBattle();
    const m = b.monster;
    const zoneId = b.zoneId;
    const goldWon = rewardGold(m.gold);
    const xpWon = rewardXp(m.xp);
    changeGold(goldWon);
    player.kills++;
    if (m.boss) player.bossesDefeated[m.id] = true;
    log(m.boss ? `${m.name} falls. The ${zoneName(zoneId)} is yours.` : `The ${m.name} screams "arghhhh!" and dies.`, "good");
    log(`You gain ${xpWon} XP and ${goldWon} gold.`, "gold");
    const drops = rollDrops(m);
    if (drops.length) log(`Loot: ${drops.join(", ")}.`, "gold");
    const levels = gainXp(xpWon);
    if (levels > 0) {
        log(`Level up! You are now level ${player.level}. Max health ${player.maxHealth}, attack ${playerAttack()}, defense ${playerDefense()}.`, "good");
        const unlocked = ZONES.filter(z => z.minLevel > player.level - levels && z.minLevel <= player.level);
        unlocked.forEach(z => log(`New area unlocked: ${z.name}.`, "gold"));
    }

    // Let the death animation play before the panel disappears and the choices appear.
    fx.spriteDeath("boss");
    sfx.play("monsterDeath");
    setActions([]);
    render();
    setTimeout(() => {
        endBattle();
        saveGame();
        fx.gold(goldWon);
        sfx.play("coin");
        if (levels > 0) {
            fx.levelUp();
            setTimeout(() => sfx.play("levelup"), 150);
        }
        setText(levels > 0 ? `Victory! You feel stronger — level ${player.level}.` : "Victory! The way forward is clear.");
        const actions: Action[] = [];
        if (zoneId) actions.push({ label: "Keep exploring", hint: zoneName(zoneId), onClick: () => zoneScreen(zoneId), kind: "danger" });
        actions.push({ label: "Return to Town Square", onClick: town });
        if (!m.boss && Math.random() < 0.25) actions.push({ label: "Investigate the strange glow", hint: "A secret hideout?", onClick: easterEgg, kind: "neutral" });
        setActions(actions);
    }, fx.DEATH_MS);
}

function zoneName(zoneId: string | null): string {
    const zone = ZONES.find(z => z.id === zoneId);
    return zone ? zone.name : "wilds";
}

export function lose(): void {
    const killer = battle ? battle.monster.name : "your own foolishness";
    player.deaths++;
    endBattle();
    log(`Slain by ${killer}.`, "bad");
    // The death screen is drawn underneath the overlay so it is already there when the overlay fades.
    deathScreen();
    fx.shake("heavy");
    fx.flash("red");
    sfx.play("death");
    void fx.overlay("/img/death.jpg", "You Died", `Slain by ${killer}.`, "death", 3000);
}

function winGame(): void {
    const m = currentBattle().monster;
    player.kills++;
    player.bossesDefeated.dragon = true;
    const goldWon = rewardGold(m.gold);
    const xpWon = rewardXp(m.xp);
    changeGold(goldWon);
    gainXp(xpWon);
    log("The Dragon's roar breaks into a gurgle. It falls, and the mountain shakes.", "good");
    log(`You gain ${xpWon} XP and ${goldWon} gold.`, "gold");

    fx.spriteDeath("boss");
    fx.shake("heavy");
    sfx.play("roar");
    setTimeout(() => sfx.play("monsterDeath"), 400);
    setActions([]);
    render();
    setTimeout(() => {
        endBattle();
        victoryScreen();
        sfx.play("victory");
        void fx.overlay("/img/victory.jpg", "Victory", "The Dragon is dead. The mountain is silent.", "victory", 3600);
    }, fx.DEATH_MS);
}
