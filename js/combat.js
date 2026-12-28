// Turn-based combat loop: player actions, statuses, enemy traits and the Dragon's AI.

const ENEMY_TURN_DELAY = 900;
const CRIT_MULTIPLIER = 1.75;
const REMATCH_REWARD = 0.35;   // bosses pay this fraction of their rewards after the first kill

function startBattle(monsterId, zoneId = null) {
    const monster = scaledMonster(MONSTERS[monsterId]);
    const rematch = Boolean(monster.boss && player.bossesDefeated[monster.id]);
    if (rematch) {
        monster.xp = Math.max(1, Math.round(monster.xp * REMATCH_REWARD));
        monster.gold = Math.max(1, Math.round(monster.gold * REMATCH_REWARD));
    }
    // New Game+ only: an ordinary enemy may turn up as an Elite.
    const elite = !monster.boss && player.ngPlus > 0 && Math.random() < ELITE.chance;
    if (elite) {
        monster.name = "Elite " + monster.name;
        monster.health = Math.round(monster.health * ELITE.health);
        monster.attack = Math.round(monster.attack * ELITE.attack);
        monster.xp = Math.round(monster.xp * ELITE.reward);
        monster.gold = Math.round(monster.gold * ELITE.reward);
    }
    const blessed = Boolean(player.blessing);
    player.blessing = false;
    battle = {
        monster,
        elite,
        revived: false,
        monsterHealth: monster.health,
        busy: false,
        turn: 0,
        focus: blessed ? FOCUS.max : FOCUS.start,   // spent on skills, refills each round
        defended: false,
        intent: null,            // what the enemy will do on its next move
        lastIntent: null,
        stagger: false,          // set by Stunning Blow, consumed by the enemy's next move
        weak: false,             // true while a staggered boss is acting
        statuses: {},            // player statuses: name -> turns remaining
        healsLeft: monster.traits.heal || 0,
        zoneId,
        rematch,
        target: "boss",          // only the Dragon has an add
        add: null,
        boss: monster.final ? { phase: 1, summoned: false, healed: false, infernoIn: DRAGON.infernoEvery, charging: false } : null
    };
    clearLog();
    hideInventory();
    if (monster.final) {
        setText("The Dragon unfurls from its hoard, scales like cooling iron, eyes like forge-light. Phase one: it comes at you on foot.");
        log("Watch its breath. When it draws deep, Defend or use a Fire Ward.", "gold");
    } else {
        setText(monster.boss ? `${monster.name} rises to meet you. There is no running from this.` : `${/^[aeiou]/i.test(monster.name) ? "An" : "A"} ${monster.name} blocks your path.`);
    }
    if (rematch) log("You have beaten this foe before. The rewards will be smaller this time.", "");
    if (elite) log("An Elite: tougher and meaner than its kind, and carrying something worth taking.", "gold");
    if (blessed) log("The shrine's blessing fills you: you begin with full focus.", "good");
    battle.intent = planIntent();
    showBattleActions();
    render();
    fx.spriteEnter();
    sfx.play(monster.boss ? "roar" : "summon");
    sfx.music(monster.boss ? "boss" : "battle");
}

function weaponName() {
    const weapon = equipped("weapon");
    return weapon ? weapon.name : "bare fists";
}

function showBattleActions() {
    const b = battle;
    const boss = Boolean(b.monster.boss);
    const weapon = equipped("weapon");
    const breakable = Boolean(weapon && Number.isFinite(weapon.durability));
    const targetName = currentTargetName();
    const bagCount = bagEntries().reduce((n, e) => n + e.qty, 0);
    const pct100 = value => Math.round(value * 100);

    const skills = SKILL_ORDER.filter(skillUnlocked).map(id => {
        const skill = SKILLS[id];
        const tooWorn = breakable && (skill.wear || 0) > 1 && weapon.durability <= skill.wear;
        const noFocus = b.focus < skill.cost;
        const useless = id === "wind" && player.health >= player.maxHealth && !hasStatus("poison") && !hasStatus("burn");
        const parts = [`${skill.cost} focus`];
        if (skill.hit) parts.push(`${pct100(playerHitChance(id))}% to hit`);
        if (id === "heavy") parts.push(`${skill.mult}x damage`);
        if (id === "bash") parts.push(boss ? "halves its next move" : "enemy loses its move");
        if (id === "wind") parts.push(`heal ${Math.round(player.maxHealth * skill.healFrac)}`);
        if (id === "execute") parts.push(targetHealthFraction() <= skill.executeBelow ? `${skill.executeMult}x damage NOW` : `${skill.executeMult}x below ${pct100(skill.executeBelow)}% health`);
        if (tooWorn) parts.push("weapon too worn");
        return { label: skill.name, hint: parts.join(" · "), onClick: () => playerTurn(id), kind: "skill", disabled: noFocus || tooWorn || useless };
    });

    const actions = [
        { label: `Attack ${b.add ? targetName : ""}`.trim(), hint: `${pct100(playerHitChance())}% to hit · ${pct100(playerCritChance())}% crit`, onClick: () => playerTurn("attack"), kind: "danger" },
        ...skills,
        { label: "Defend", hint: `Halve damage, recover ${defendHeal()} health and extra focus, shrug off stuns`, onClick: () => playerTurn("defend") },
        { label: "Use Item", hint: bagCount ? `${bagCount} items in bag` : "Bag is empty", onClick: showItemActions, disabled: !bagCount },
        { label: "Flee", hint: boss ? "Bosses cannot be escaped" : `${pct100(fleeChance())}% chance to escape`, onClick: () => playerTurn("run"), kind: "neutral", disabled: boss }
    ];
    if (b.add) {
        const other = b.target === "boss" ? b.add.name : b.monster.name;
        actions.splice(1, 0, { label: `Switch target to ${other}`, hint: "Free action", onClick: switchTarget, kind: "neutral" });
    }
    setActions(actions);
}

function targetHealthFraction() {
    const b = battle;
    if (b.target === "add" && b.add) return b.add.health / b.add.maxHealth;
    return b.monsterHealth / b.monster.health;
}

function currentTargetName() {
    return battle.target === "add" && battle.add ? battle.add.name : battle.monster.name;
}

function switchTarget() {
    if (!battle || battle.busy || !battle.add) return;
    battle.target = battle.target === "boss" ? "add" : "boss";
    log(`You turn to face the ${currentTargetName()}.`, "player");
    showBattleActions();
    render();
}

function showItemActions() {
    if (!battle || battle.busy) return;
    const b = battle;
    const items = bagEntries().map(item => ({
        label: `${item.name} (x${item.qty})`,
        hint: item.desc,
        disabled: Boolean(item.flee && b.monster.boss) || Boolean(item.heal && player.health >= player.maxHealth),
        onClick: () => playerTurn("item", item.id)
    }));
    setActions([...items, { label: "Back", onClick: showBattleActions, kind: "neutral" }]);
}

function defendHeal() {
    return Math.max(5, Math.round(player.maxHealth * 0.06));
}

function fleeChance() {
    return Math.min(0.9, 0.5 + playerDodgeChance() + Math.max(0, (player.level - battle.monster.level) * 0.05));
}

function playerHitChance(action = "attack") {
    // Desperation sharpens a normal swing (never misses below 20% health), but skills keep
    // their own odds and a flying Dragon is still hard to reach.
    const skill = SKILLS[action];
    const desperate = player.health < player.maxHealth * 0.2;
    let chance = skill ? skill.hit : desperate ? 1 : 0.85;
    if (battle.boss && battle.boss.phase === 2 && battle.target === "boss") chance *= DRAGON.airborneHitPenalty;
    return chance;
}

function variance(low = 0.85, high = 1.15) {
    return low + Math.random() * (high - low);
}

/** Damage the player deals, after enemy armor. */
function playerDamage(action = "attack") {
    const skill = SKILLS[action] || {};
    const b = battle;
    const weapon = equipped("weapon");
    let raw = playerAttack() * variance();
    let mult = skill.mult || 1;
    if (skill.executeBelow && targetHealthFraction() <= skill.executeBelow) mult = skill.executeMult;
    raw *= mult;
    if (weapon && weapon.bonusVs && b.monster.kind === weapon.bonusVs) raw *= 1.5;
    raw *= 1 + passiveValue("damage");
    if (hasStatus("strength")) raw *= 1.5;
    if (hasStatus("weakened")) raw *= 0.7;
    const crit = Math.random() < playerCritChance() + (skill.critBonus || 0);
    if (crit) raw *= CRIT_MULTIPLIER;
    const target = b.target === "add" && b.add ? b.add : b.monster;
    let armor = target.defense || 0;
    if (weapon && weapon.pierce) armor *= 1 - weapon.pierce;
    return { damage: Math.max(1, Math.round(raw - armor)), crit };
}

/** Damage the monster deals, after player armor and Defend. Never negative, never zero. */
function monsterDamage(multiplier = 1) {
    let raw = battle.monster.attack * variance(0.8, 1.2) * multiplier;
    if (hasStatus("defend")) raw *= 0.5;
    if (battle.weak) raw *= 0.5;
    return Math.max(1, Math.round(raw - playerDefense()));
}

function fireDamage(amount) {
    if (hasStatus("fireward")) return 0;
    return Math.max(0, Math.round(amount * (1 - Math.min(0.9, passiveValue("fireResist")))));
}

// ---- Statuses ----

function hasStatus(name) {
    return (battle.statuses[name] || 0) > 0;
}

function addStatus(name, turns) {
    battle.statuses[name] = Math.max(battle.statuses[name] || 0, turns);
}

function clearStatus(name) {
    delete battle.statuses[name];
}

/** Ticks damage-over-time at the end of the round. Returns false if the player died. */
function tickStatuses() {
    const b = battle;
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
    Object.keys(b.statuses).forEach(name => {
        if (name === "stun") return;   // stun is consumed when it skips a turn
        const remaining = (b.statuses[name] || 0) - 1;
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

function playerTurn(action, itemId) {
    if (!battle || battle.busy) return;   // guards against stacked clicks
    const b = battle;
    const skill = SKILLS[action] || null;
    if (skill && (!skillUnlocked(action) || b.focus < skill.cost)) return;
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
    if (skill) b.focus -= skill.cost;

    switch (action) {
        case "run": {
            if (b.monster.boss) {
                log("There is nowhere to run.", "bad");
                break;
            }
            if (Math.random() < fleeChance()) {
                const escapedFrom = b.monster.name;
                sfx.play("flee");
                leaveFight();
                setText(`You escaped the ${escapedFrom} with your life.`);
                return;
            }
            log(`You try to flee, but the ${b.monster.name} cuts you off!`, "bad");
            break;
        }
        case "defend": {
            addStatus("defend", 1);
            b.defended = true;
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
        case "wind": {
            const before = player.health;
            const cured = skill.cure.filter(hasStatus);
            skill.cure.forEach(clearStatus);
            fx.playerCast();
            changeHealth(Math.round(player.maxHealth * skill.healFrac));
            if (player.health === before) sfx.play("heal");
            log(`You steady your breathing and recover ${player.health - before} health${cured.length ? `, shaking off ${cured.map(c => (STATUS_LABELS[c] || c).toLowerCase()).join(" and ")}` : ""}.`, "good");
            render();
            break;
        }
        case "attack":
        case "heavy":
        case "bash":
        case "execute": {
            const heavy = action === "heavy";
            const verb = { heavy: "slam", bash: "bash", execute: "drive your blade into" }[action] || "hit";
            const name = weaponName();
            fx.playerAttack();
            const hittingAdd = Boolean(b.target === "add" && b.add);
            const targetKey = hittingAdd ? "add" : "boss";
            if (Math.random() < playerHitChance(action)) {
                const { damage, crit } = playerDamage(action);
                fx.spriteHit(targetKey, crit);
                fx.float(String(damage), crit ? "crit" : "dmg", fx.sprites[targetKey]());
                if (crit) fx.flash("white");
                sfx.play(crit ? "crit" : heavy ? "heavy" : "slash");
                setTimeout(() => sfx.play("monsterHit"), 60);
                if (hittingAdd) {
                    b.add.health -= damage;
                    log(`${crit ? "CRITICAL! " : ""}You ${verb} the ${b.add.name} for ${damage}.`, crit ? "good" : "player");
                    if (skill && skill.stagger && b.add.health > 0) {
                        b.add.stunned = true;
                        sfx.play("stun");
                        log(`The ${b.add.name} reels and will lose its next bite.`, "good");
                    }
                    if (b.add.health <= 0) {
                        log(`The ${b.add.name} crashes to the ground, dead.`, "good");
                        fx.spriteDeath("add");
                        sfx.play("monsterDeath");
                        b.add = null;
                        b.target = "boss";
                    }
                } else {
                    b.monsterHealth -= damage;
                    log(`${crit ? "CRITICAL! " : ""}You ${verb} the ${b.monster.name} with your ${name} for ${damage}.`, crit ? "good" : "player");
                    if (skill && skill.stagger && b.monsterHealth > 0) {
                        b.stagger = true;
                        sfx.play("stun");
                        log(b.monster.boss ? `${b.monster.name} staggers. Its next move will land at half strength.` : `The ${b.monster.name} reels and will lose its next move.`, "good");
                    }
                    applyReflect(damage);
                }
                applyLifestealToPlayer(damage);
            } else {
                fx.spriteMiss(targetKey);
                fx.float("MISS", "miss", fx.sprites[targetKey]());
                sfx.play("miss");
                log(`You ${heavy ? "wind up a heavy blow" : action === "bash" ? "swing for its head" : action === "execute" ? "go for the kill" : "swing"} and miss${b.boss && b.boss.phase === 2 && !hittingAdd ? " — it is too high up" : ""}.`, "player");
            }
            wearWeapon(skill ? skill.wear || 1 : 1);
            render();
            if (player.health <= 0) return lose();
            if (b.monsterHealth <= 0) return b.monster.final ? winGame() : defeatMonster();
            break;
        }
    }

    finishPlayerTurn();
}

/** Returns "fled" when the item ended the battle. */
function useItemInCombat(itemId) {
    const b = battle;
    const def = itemId ? itemDef(itemId) : null;
    if (!def || !takeFromBag(itemId)) {
        log("You fumble in your bag and find nothing useful.", "bad");
        return;
    }
    fx.playerCast();
    if (def.heal) {
        const before = player.health;
        changeHealth(def.heal);
        log(`You drink a ${def.name} and recover ${player.health - before} health.`, "good");
    }
    if (def.cure) {
        const cured = def.cure.filter(hasStatus);
        def.cure.forEach(clearStatus);
        sfx.play("heal");
        log(cured.length ? `The ${def.name} cures your ${cured.map(c => (STATUS_LABELS[c] || c).toLowerCase()).join(" and ")}.` : `You take the ${def.name}. Nothing to cure, but it tastes awful.`, "good");
    }
    if (def.buff) {
        const turns = def.turns || 1;
        // Statuses tick down at the end of every round, including this one. A ward has to cover
        // `turns` enemy attacks starting now; an attack buff has to cover `turns` of your own
        // swings starting next round, so it needs one extra tick.
        addStatus(def.buff, def.buff === "fireward" ? turns : turns + 1);
        if (def.buff === "fireward") clearStatus("burn");
        sfx.play(def.buff === "fireward" ? "defend" : "levelup");
        fx.flash(def.buff === "fireward" ? "poison" : "gold");
        log(`You use the ${def.name}. ${STATUS_LABELS[def.buff] || def.buff} for ${turns} turns.`, "good");
    }
    if (def.flee) {
        sfx.play("flee");
        if (b.monster.boss) {
            log("The smoke clears. The boss is still there, and it is not amused.", "bad");
        } else {
            leaveFight();
            setText("The smoke bomb worked. You live to fight another day.");
            return "fled";
        }
    }
    render();
}

function finishPlayerTurn() {
    setTimeout(enemyTurn, ENEMY_TURN_DELAY);
}

function applyReflect(damage) {
    const reflect = battle.monster.traits.reflect;
    if (!reflect) return;
    const back = Math.max(1, Math.round(damage * reflect));
    changeHealth(-back);
    log(`The ${battle.monster.name}'s hide reflects ${back} damage back at you.`, "bad");
}

function applyLifestealToPlayer(damage) {
    const steal = passiveValue("lifesteal");
    if (!steal || player.health <= 0 || player.health >= player.maxHealth) return;
    const before = player.health;
    changeHealth(Math.round(damage * steal), "silent");
    if (player.health > before) {
        fx.playerHealed(player.health - before);
        log(`Your Vampire Fang drinks ${player.health - before} health.`, "good");
    }
}

function monsterHeals(amount, target = "boss") {
    fx.spriteHeal(target);
    fx.float("+" + amount, "heal", fx.sprites[target]());
    sfx.play("heal");
}

// ---- Enemy intents ----
// The enemy picks its next move at the end of every round and shows it, so the player can answer it.

function planIntent() {
    const b = battle;
    const m = b.monster;
    if (m.final) return planDragon();
    if (b.healsLeft > 0 && b.monsterHealth < m.health * 0.5) return { type: "heal" };
    if (m.traits.double_strike && Math.random() < m.traits.double_strike) return { type: "double" };
    if (b.turn > 0 && b.lastIntent !== "crush" && Math.random() < CRUSH.chance) return { type: "crush" };
    return { type: "attack" };
}

function estimateHit(multiplier = 1, attack = battle.monster.attack) {
    return Math.max(1, Math.round(attack * multiplier - playerDefense()));
}

/** What the stage shows for the enemy's planned move: { text, kind: "" | "danger" | "calm" }. */
function intentInfo() {
    const b = battle;
    if (!b || !b.intent) return null;
    if (b.stagger) return b.monster.boss ? { text: "Staggered · next move at half strength", kind: "calm" } : { text: "Stunned · loses its next move", kind: "calm" };
    const m = b.monster;
    const enrage = b.boss && b.boss.phase === 3 ? DRAGON.enrageMultiplier : 1;
    switch (b.intent.type) {
        case "attack": return { text: `Attack · about ${estimateHit()} damage`, kind: "" };
        case "double": return { text: `Two quick strikes · about ${estimateHit()} each`, kind: "danger" };
        case "crush": return { text: `Winding up a crushing blow · about ${estimateHit(CRUSH.mult)} — Defend or stun it`, kind: "danger" };
        case "heal": return { text: "Gathering itself to heal", kind: "calm" };
        case "claws": return { text: `${enrage > 1 ? "Enraged claws" : "Claws"} · about ${estimateHit(enrage)} damage`, kind: "" };
        case "fire": return { text: `Fire breath · about ${fireDamage(m.attack * DRAGON.fireBreath * enrage)} fire damage`, kind: "danger" };
        case "tail": return { text: `Tail sweep · about ${estimateHit(0.9)} — stuns unless you Defend`, kind: "danger" };
        case "roar": return { text: "Roar · will weaken your attacks", kind: "" };
        case "summon": return { text: "Calling something down from the cliffs", kind: "danger" };
        case "charge": return { text: "Drawing a deep breath…", kind: "danger" };
        case "inferno": return { text: `INFERNO · about ${fireDamage(player.maxHealth * DRAGON.infernoFraction)} — Defend or use a Fire Ward`, kind: "danger" };
        default: return null;
    }
}

function enemyTurn() {
    if (!battle) return;
    const b = battle;
    const m = b.monster;
    const intent = b.intent || { type: "attack" };
    const staggered = b.stagger;
    b.stagger = false;
    b.lastIntent = intent.type;
    b.weak = staggered && Boolean(m.boss);
    if (m.final) return dragonTurn(intent);

    if (staggered && !m.boss) {
        log(`The ${m.name} is still reeling and loses its turn.`, "good");
        return endEnemyTurn();
    }

    // Self-heal takes the whole turn.
    if (intent.type === "heal" && b.healsLeft > 0) {
        b.healsLeft--;
        const heal = Math.round(m.health * 0.2);
        b.monsterHealth = Math.min(m.health, b.monsterHealth + heal);
        monsterHeals(heal);
        log(`The ${m.name} chants and heals ${heal} health.`, "enemy");
        return endEnemyTurn();
    }

    const crush = intent.type === "crush";
    const strikes = intent.type === "double" ? 2 : 1;
    if (strikes === 2) log(`The ${m.name} attacks twice!`, "enemy");

    for (let i = 0; i < strikes; i++) {
        fx.spriteAttack("boss");
        if (Math.random() < playerDodgeChance()) {
            playerDodges();
            log(`You dodge the ${m.name}'s ${crush ? "crushing blow" : "attack"}.`, "good");
            continue;
        }
        const damage = monsterDamage(crush ? CRUSH.mult : 1);
        changeHealth(-damage);
        if (crush) fx.shake("heavy");
        log(crush ? `The ${m.name}'s crushing blow lands for ${damage}${hasStatus("defend") ? " through your guard" : ""}!` : `The ${m.name} hits you for ${damage}.`, "enemy");
        applyEnemyTraits(damage);
        if (player.health <= 0) break;
    }

    render();
    if (player.health <= 0) return lose();
    endEnemyTurn();
}

function playerDodges() {
    fx.float("DODGE", "miss", fx.sprites.player());
    sfx.play("miss");
}

function applyEnemyTraits(damage) {
    const b = battle;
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

function dragonPhase() {
    const frac = battle.monsterHealth / battle.monster.health;
    if (frac <= DRAGON.phase3At) return 3;
    if (frac <= DRAGON.phase2At) return 2;
    return 1;
}

function dragonHit(multiplier, label) {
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

function dragonFire(amount, label, burnTurns) {
    fx.spriteAttack("boss");
    let damage = fireDamage(amount);
    if (hasStatus("defend")) damage = Math.round(damage * 0.5);
    if (battle.weak) damage = Math.round(damage * 0.5);
    if (damage <= 0) {
        fx.flash("poison");
        sfx.play("defend");
        log(`The Dragon's ${label} washes over you harmlessly.`, "good");
        return;
    }
    changeHealth(-damage, "fire");
    log(`The Dragon's ${label} sears you for ${damage}.`, "enemy");
    if (burnTurns && !hasStatus("fireward") && !hasStatus("burn")) {
        addStatus("burn", burnTurns);
        log("You catch fire!", "bad");
    }
}

function planDragon() {
    const b = battle.boss;
    if (b.phase === 1) return { type: Math.random() < 0.3 ? "fire" : "claws" };
    if (b.phase === 2) {
        if (!battle.add && !b.summoned) return { type: "summon" };
        const roll = Math.random();
        return { type: roll < 0.4 ? "tail" : roll < 0.7 ? "roar" : "fire" };
    }
    if (b.charging) return { type: "inferno" };
    if (b.infernoIn <= 1) return { type: "charge" };
    return { type: Math.random() < 0.35 ? "fire" : "claws" };
}

function dragonTurn(intent) {
    const state = battle;
    const b = state.boss;
    const m = state.monster;
    if (!b) return endEnemyTurn();
    // Phases never regress, even after the enrage heal pushes its health back up.
    const newPhase = Math.max(b.phase, dragonPhase());

    if (newPhase !== b.phase) {
        b.phase = newPhase;
        if (newPhase === 2) {
            fx.spriteState("airborne", true);
            fx.shake("light");
            sfx.play("roar");
            log("The Dragon roars and takes to the air! Your attacks against it are harder to land.", "bad");
            setText("Phase two: the Dragon circles above you, hard to reach. Kill what it sends down, and guard against its tail.");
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
                state.monsterHealth = Math.min(m.health, state.monsterHealth + heal);
                monsterHeals(heal);
                log(`Molten blood knits its wounds: it recovers ${heal} health.`, "enemy");
            }
            b.infernoIn = DRAGON.infernoEvery;
            b.charging = false;
            setText("Phase three: enraged. Every few turns it will draw breath for an Inferno. Defend or ward yourself when it does.");
            return endEnemyTurn();
        }
    }

    const enrage = b.phase === 3 ? DRAGON.enrageMultiplier : 1;
    switch (intent.type) {
        case "summon": {
            b.summoned = true;
            const scale = m.health / MONSTERS.dragon.health;
            state.add = {
                name: DRAGON.drake.name,
                health: Math.round(DRAGON.drake.health * scale),
                maxHealth: Math.round(DRAGON.drake.health * scale),
                attack: Math.round(DRAGON.drake.attack * scale),
                defense: DRAGON.drake.defense,
                spriteId: "drake_whelp",
                stunned: false
            };
            sfx.play("summon");
            log(`The Dragon shrieks and a ${state.add.name} drops from the cliffs to fight beside it!`, "bad");
            break;
        }
        case "tail": {
            const damage = dragonHit(0.9, "tail sweep");
            if (damage > 0 && !hasStatus("defend") && !hasStatus("stun")) {
                addStatus("stun", 1);
                sfx.play("stun");
                log("The sweep knocks you flat. You are stunned!", "bad");
            }
            break;
        }
        case "roar":
            addStatus("weakened", 3);
            fx.shake("light");
            sfx.play("roar");
            log("The Dragon ROARS. Your arms feel like lead: damage reduced for 2 turns.", "bad");
            break;
        case "charge":
            b.charging = true;
            fx.spriteState("charging", true);
            sfx.play("charge");
            log("The Dragon draws a deep, rattling breath. INFERNO next turn! Defend or use a Fire Ward!", "gold");
            setText("It is charging an Inferno. Defend, or use a Fire Ward, or lose most of your health.");
            break;
        case "inferno":
            b.charging = false;
            b.infernoIn = DRAGON.infernoEvery;
            fx.spriteState("charging", false);
            fx.shake("heavy");
            dragonFire(player.maxHealth * DRAGON.infernoFraction, "INFERNO", 2);
            break;
        case "fire":
            dragonFire(m.attack * DRAGON.fireBreath * enrage, "fire breath", 2);
            break;
        default:
            dragonHit(enrage, enrage > 1 ? "enraged claws" : "claws");
    }
    if (b.phase === 3 && intent.type !== "charge" && intent.type !== "inferno") b.infernoIn--;
    if (state.add && player.health > 0) drakeTurn();

    render();
    if (player.health <= 0) return lose();
    endEnemyTurn();
}

function drakeTurn() {
    const add = battle.add;
    if (!add) return;
    if (add.stunned) {
        add.stunned = false;
        return;
    }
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

function endEnemyTurn() {
    if (!battle) return;
    if (!tickStatuses()) return lose();
    const b = battle;
    b.weak = false;
    b.focus = Math.min(FOCUS.max, b.focus + FOCUS.perTurn + (b.defended ? FOCUS.defendBonus : 0));
    b.defended = false;
    b.intent = planIntent();
    b.busy = false;
    showBattleActions();
    render();
}

function wearWeapon(amount) {
    const piece = gearByUid(player.equipment.weapon);
    if (!piece || piece.durability === null || piece.durability === Infinity) return;
    piece.durability -= amount;
    if (piece.durability > 0) {
        if (piece.durability <= 3) log(`Your ${gearView(piece).name} is about to break (${piece.durability} uses left).`, "bad");
        return;
    }
    const brokenName = gearView(piece).name;
    removeGear(piece.uid);
    // Fall back to the best remaining weapon so you are never left swinging nothing.
    const fallback = player.gear
        .filter(g => itemDef(g.id).type === "weapon")
        .sort((a, b) => (gearView(b).power || 0) - (gearView(a).power || 0))[0];
    if (fallback) equipItem(fallback.uid);
    sfx.play("stun");
    fx.shake("light");
    log(`Your ${brokenName} shatters! You switch to your ${weaponName()}.`, "bad");
}

// ---- Battle end ----

function endBattle() {
    battle = null;
    render();
}

/** After an escape: back to the map the fight began on, or to town when the zone has no map. */
function leaveFight() {
    const zone = ZONES.find(z => z.id === battle.zoneId);
    endBattle();
    if (zone && zone.map && world.available()) zoneScreen(zone.id); else town();
}

function defeatMonster() {
    const b = battle;
    const m = b.monster;
    const healthLeft = player.health / player.maxHealth;   // before a level-up heals the hero
    const zoneId = b.zoneId;
    const openBefore = ZONES.filter(zoneUnlocked).map(z => z.id);
    const goldWon = rewardGold(m.gold);
    const xpWon = rewardXp(m.xp);
    changeGold(goldWon);
    player.kills++;
    if (m.boss) { player.bossesDefeated[m.id] = true; world.bossFell(m.id); }
    log(m.boss ? `${m.name} falls. The ${placeName(zoneId)} is yours.` : `The ${m.name} screams "arghhhh!" and dies.`, "good");
    log(`You gain ${xpWon} XP and ${goldWon} gold.`, "gold");
    const drops = rollDrops(m);
    if (drops.length) log(`Loot: ${drops.join(", ")}.`, "gold");
    if (b.elite) player.elitesKilled++;
    bountyProgress(m.id).forEach(line => log(line, "gold"));
    const gearDrop = rollGearDrop(m, b.rematch, b.elite);
    if (gearDrop) log(`The ${m.name} was carrying a ${gearDrop.name}! It is in your pack.`, "gold");
    const levelBefore = player.level;
    const levels = gainXp(xpWon);
    if (levels > 0) {
        log(`Level up! You are now level ${player.level}. Max health ${player.maxHealth}, attack ${playerAttack()}, defense ${playerDefense()}.`, "good");
        SKILL_ORDER.filter(id => SKILLS[id].level > levelBefore && SKILLS[id].level <= player.level)
            .forEach(id => log(`New skill: ${SKILLS[id].name}. ${SKILLS[id].desc}`, "gold"));
    }
    ZONES.filter(z => zoneUnlocked(z) && !openBefore.includes(z.id)).forEach(z => log(`New area unlocked: ${z.name}.`, "gold"));
    const earned = checkAchievements({ killed: m.id, healthLeft });
    if (levels > 0) log(`You have ${perkPoints()} perk point${perkPoints() === 1 ? "" : "s"} to spend on the Hero screen.`, "gold");

    // Let the death animation play before the panel disappears and the choices appear.
    fx.spriteDeath("boss");
    sfx.play("monsterDeath");
    setActions([]);
    render();
    setTimeout(() => {
        endBattle();
        saveGame();
        announceAchievements(earned);
        sfx.music("wild");
        fx.gold(goldWon);
        sfx.play("coin");
        if (levels > 0) {
            fx.levelUp();
            setTimeout(() => sfx.play("levelup"), 150);
        }
        if (m.boss && zoneId) return bossFallenScreen(m.id, zoneId);
        setText(levels > 0 ? `Victory! You feel stronger — level ${player.level}.` : "Victory! The way forward is clear.");
        const actions = [];
        if (zoneId) actions.push({ label: "Keep exploring", hint: zoneName(zoneId), onClick: () => zoneScreen(zoneId), kind: "danger" });
        if (perkPoints() > 0) actions.push({ label: "Spend perk points", hint: `${perkPoints()} to spend`, onClick: () => heroScreen(zoneId ? () => zoneScreen(zoneId) : town) });
        actions.push({ label: "Return to Town Square", onClick: town });
        setActions(actions);
    }, fx.DEATH_MS);
}

function zoneName(zoneId) {
    const zone = ZONES.find(z => z.id === zoneId);
    return zone ? zone.name : "wilds";
}

/** The zone's name for use after "the": "Cave", not "The Cave". */
const placeName = zoneId => zoneName(zoneId).replace(/^The /, "");

/** Phoenix Feather: once per fight, a killing blow leaves the hero standing. Returns true if it fired. */
function tryRevive() {
    const b = battle;
    const share = b ? passiveValue("revive") : 0;
    if (!b || !share || b.revived) return false;
    b.revived = true;
    player.health = 0;
    changeHealth(Math.max(1, Math.round(player.maxHealth * share)));
    ["poison", "burn", "stun"].forEach(clearStatus);
    fx.flash("gold");
    log("Your Phoenix Feather burns to ash, and you rise from the killing blow.", "gold");
    if (b.monsterHealth <= 0) {
        if (b.monster.final) winGame(); else defeatMonster();
        return true;
    }
    b.weak = false;
    b.defended = false;
    b.intent = planIntent();
    b.busy = false;
    showBattleActions();
    render();
    return true;
}

function lose() {
    if (tryRevive()) return;
    const killer = battle ? battle.monster.name : "your own foolishness";
    player.deaths++;
    endBattle();
    log(`Slain by ${killer}.`, "bad");
    // The death screen is drawn underneath the overlay so it is already there when the overlay fades.
    deathScreen();
    fx.shake("heavy");
    fx.flash("red");
    sfx.play("death");
    sfx.music(null);
    fx.overlay("img/death.svg", "You Died", `Slain by ${killer}.`, "death", 3000);
}

function winGame() {
    const m = battle.monster;
    const healthLeft = player.health / player.maxHealth;   // before a level-up heals the hero
    player.kills++;
    player.bossesDefeated[m.id] = true;
    world.bossFell(m.id);
    const goldWon = rewardGold(m.gold);
    const xpWon = rewardXp(m.xp);
    changeGold(goldWon);
    gainXp(xpWon);
    const trophy = rollGearDrop(m, battle.rematch);
    const earned = checkAchievements({ killed: m.id, healthLeft });
    log("The Dragon's roar breaks into a gurgle. It falls, and the mountain shakes.", "good");
    log(`You gain ${xpWon} XP and ${goldWon} gold.`, "gold");
    if (trophy) log(`In the hoard you find a ${trophy.name}.`, "gold");

    fx.spriteDeath("boss");
    fx.shake("heavy");
    sfx.music(null);
    sfx.play("roar");
    setTimeout(() => sfx.play("monsterDeath"), 400);
    setActions([]);
    render();
    setTimeout(() => {
        endBattle();
        victoryScreen();
        announceAchievements(earned);
        sfx.play("victory");
        fx.overlay("img/victory.svg", "Victory", "The Dragon is dead. The mountain is silent.", "victory", 3600);
    }, fx.DEATH_MS);
}
