// Screens outside of combat and game bootstrap.

import "./style.css";
import { MONSTERS, NG_PLUS, SLOT_TYPES, TIER_UNLOCK_LEVEL, ZONES, innPrice } from "./data";
import { sfx } from "./audio";
import { fx } from "./fx";
import {
    addGear, addToBag, bagEntries, changeGold, changeHealth, deleteSave, equipItem, equipped, hasSave, itemDef,
    loadGame, newPlayer, ownsGear, pickEncounter, player, playerAttack, playerCritChance, playerDefense,
    playerDodgeChance, removeGear, saveGame, sellValue, setBattle, storeStock, storeTierUnlocked, takeFromBag,
    unequipItem, zoneUnlocked
} from "./state";
import { clearLog, hideInventory, itemStatText, render, setActions, setText, showListPanel, showPanelHtml, summaryHtml } from "./ui";
import { lose, startBattle } from "./combat";
import type { Action, ItemType, ListRow, ListTag } from "./types";

type BackFn = () => void;

function runSummary(): [string, string][] {
    return [
        ["Level", String(player.level)],
        ["Kills", String(player.kills)],
        ["Bosses slain", String(Object.keys(player.bossesDefeated).length)],
        ["Gold", String(player.gold)],
        ["Deaths", String(player.deaths)],
        ...(player.ngPlus ? [["New Game+", String(player.ngPlus)] as [string, string]] : [])
    ];
}

// ---- Title ----

export function titleScreen(): void {
    setBattle(null);
    clearLog();
    const saved = hasSave();
    render();
    setText("A dragon sleeps under the mountain, and the town below has stopped pretending it will stay asleep.");
    showPanelHtml(`<div class="title-card">
        <h2>Dragon's Reckoning</h2>
        <p>Arm yourself at the market, learn the five wilds and what hunts in them, and when you are strong enough, climb to the lair.
        The Dragon changes as it bleeds. Watch for its breath.</p>
        <p class="controls">Click an action or press its number key (1-9). Progress autosaves whenever you are safely out of combat.</p>
    </div>`);
    setActions([
        ...(saved ? [{ label: "Continue", hint: "Resume your last autosave", onClick: continueGame } as Action] : []),
        { label: saved ? "New Game" : "Begin", hint: saved ? "Overwrites your save" : "Start your journey", onClick: startNewGame, kind: saved ? "danger" : "" }
    ]);
}

function continueGame(): void {
    if (!loadGame()) {
        startNewGame();
        setText("Your save could not be read, so a new journey begins.");
        return;
    }
    town();
    setText(`Welcome back. Level ${player.level}, ${player.gold} gold${player.ngPlus ? `, New Game+${player.ngPlus}` : ""}. The town is as you left it.`);
}

function startNewGame(): void {
    deleteSave();
    newPlayer();
    town();
}

// ---- Town ----

export function town(): void {
    setBattle(null);
    clearLog();
    hideInventory();
    render();
    const saved = saveGame();
    setText("You stand in the town square. Merchants call out their wares and the cave looms in the distance." + (saved ? " (Progress saved.)" : ""));
    setActions([
        { label: "Visit the Market", hint: "Blacksmith, trinkets and potions", onClick: goStore },
        { label: "Open Inventory", hint: "Equip gear, use potions, sell items", onClick: () => inventoryScreen(town) },
        { label: "Rest at the Inn", hint: `Full heal for ${innPrice(player.level)} gold`, onClick: restAtInn, disabled: player.health >= player.maxHealth },
        { label: "Set Out", hint: "Choose where to venture", onClick: worldMap, kind: "danger" },
        { label: "Title Screen", hint: "Save and return to the title", onClick: titleScreen, kind: "neutral" }
    ]);
}

function restAtInn(): void {
    const price = innPrice(player.level);
    if (player.health >= player.maxHealth) return;
    if (player.gold < price) {
        town();
        setText(`The innkeeper wants ${price} gold for a bed. You have ${player.gold}. "No coin, no cot."`);
        return;
    }
    changeGold(-price);
    fx.gold(-price);
    changeHealth(player.maxHealth);
    town();
    setText(`You pay ${price} gold and sleep until dawn. Health fully restored (${player.health} / ${player.maxHealth}).`);
}

// ---- Store ----

function goStore(): void {
    hideInventory();
    setText("The market is busy. A blacksmith hammers at an anvil, a hooded trader fiddles with trinkets, and the apothecary's shelves glow with potions.");
    setActions([
        { label: "Blacksmith", hint: "Weapons and armor", onClick: () => shopScreen("blacksmith") },
        { label: "Trinket Trader", hint: "Accessories with passive bonuses", onClick: () => shopScreen("trinkets") },
        { label: "Apothecary", hint: "Potions and consumables", onClick: () => shopScreen("apothecary") },
        { label: "Back to Town Square", onClick: town, kind: "neutral" }
    ]);
}

type ShopId = "blacksmith" | "trinkets" | "apothecary";

const SHOPS: Record<ShopId, { title: string; types: ItemType[]; text: string }> = {
    blacksmith: { title: "Blacksmith", types: ["weapon", "armor"], text: "The blacksmith wipes soot from his brow. \"Steel for every purse, if the purse is heavy enough.\"" },
    trinkets: { title: "Trinket Trader", types: ["accessory"], text: "\"Charms, rings, boots that remember how to run. One at a time, though. Magic quarrels.\"" },
    apothecary: { title: "Apothecary", types: ["consumable"], text: "Bottles clink as the apothecary turns. \"Drink before you bleed out, not after.\"" }
};

function shopScreen(shopId: ShopId): void {
    const shop = SHOPS[shopId];
    setText(shop.text);
    const sections = shop.types.map(type => ({
        title: type === "consumable" ? "Potions & Supplies" : type.charAt(0).toUpperCase() + type.slice(1) + "s",
        rows: storeStock(type).map((item): ListRow => ({
            title: item.name,
            tags: [
                { text: `${item.price} gold`, kind: "price" },
                ...(item.unlocked ? [] : [{ text: `Unlocks at level ${TIER_UNLOCK_LEVEL[item.tier]}` }]),
                ...(item.owned ? [{ text: "Owned", kind: "equipped" }] : []),
                ...(type === "consumable" && player.bag[item.id] ? [{ text: `Have ${player.bag[item.id]}` }] : [])
            ],
            desc: [itemStatText(item), item.desc].filter(Boolean).join(" — "),
            locked: !item.unlocked,
            equipped: item.owned,
            buttons: [{
                label: item.owned ? "Owned" : "Buy",
                disabled: !item.unlocked || item.owned || player.gold < item.price,
                onClick: () => buyItem(item.id, shopId)
            }]
        }))
    }));
    showListPanel(sections);
    setActions([
        { label: "Sell items", hint: "Open your inventory", onClick: () => inventoryScreen(() => shopScreen(shopId)) },
        { label: "Back to Market", onClick: goStore, kind: "neutral" },
        { label: "Back to Town Square", onClick: town, kind: "neutral" }
    ]);
}

function buyItem(id: string, shopId: ShopId): void {
    const def = itemDef(id);
    if (!storeTierUnlocked(def.tier) || player.gold < def.price) return;
    if (def.type !== "consumable" && ownsGear(id)) return;
    changeGold(-def.price);
    fx.gold(-def.price);
    sfx.play(def.type === "consumable" ? "coin" : "equip");
    let message: string;
    if (def.type === "consumable") {
        addToBag(id);
        message = `You buy a ${def.name}. You now carry ${player.bag[id]}.`;
    } else {
        const piece = addGear(id);
        const current = equipped(def.type);
        const upgrade = !current || (def.power || 0) > (current.power || 0) || (def.defense || 0) > (current.defense || 0) || def.type === "accessory";
        if (upgrade) {
            equipItem(piece.uid);
            message = `You buy the ${def.name} and equip it right away.`;
        } else {
            message = `You buy the ${def.name}. It waits in your pack.`;
        }
    }
    render();
    shopScreen(shopId);
    setText(message);
}

// ---- Inventory ----

function inventoryScreen(back: BackFn = town): void {
    const slotRows = SLOT_TYPES.map((slot): ListRow => {
        const item = equipped(slot);
        const tags: ListTag[] = item && item.durability !== null && item.durability !== Infinity ? [{ text: `${item.durability} uses left` }] : [];
        return {
            title: `${slot.charAt(0).toUpperCase() + slot.slice(1)}: ${item ? item.name : "none"}`,
            desc: item ? [itemStatText(item), item.desc].filter(Boolean).join(" — ") : "Nothing equipped.",
            tags,
            buttons: item && item.price > 0 ? [{ label: "Unequip", disabled: false, onClick: () => { unequipItem(slot); render(); inventoryScreen(back); } }] : []
        };
    });

    const gearRows = player.gear
        .filter(piece => !SLOT_TYPES.some(slot => player.equipment[slot] === piece.uid))
        .map((piece): ListRow => {
            const def = itemDef(piece.id);
            return {
                title: def.name,
                desc: [itemStatText({ ...def, durability: piece.durability }), def.desc].filter(Boolean).join(" — "),
                tags: [{ text: def.type }],
                buttons: [
                    { label: "Equip", onClick: () => { equipItem(piece.uid); sfx.play("equip"); render(); inventoryScreen(back); } },
                    { label: `Sell (+${sellValue(piece.id)})`, kind: "sell", disabled: def.price === 0, onClick: () => sellGear(piece.uid, back) }
                ]
            };
        });

    const bagRows = bagEntries().map((item): ListRow => ({
        title: item.name,
        tags: [{ text: `x${item.qty}` }],
        desc: item.desc,
        buttons: [
            { label: "Use", disabled: Boolean(item.combatOnly) || Boolean(item.heal && player.health >= player.maxHealth), onClick: () => useConsumableOutOfCombat(item.id, back) },
            { label: `Sell (+${sellValue(item.id)})`, kind: "sell", onClick: () => sellConsumable(item.id, back) }
        ]
    }));

    showListPanel([
        { title: "Equipped", rows: slotRows },
        { title: "Pack", rows: gearRows, empty: "No spare gear." },
        { title: "Bag", rows: bagRows, empty: "No consumables. The apothecary sells potions." }
    ]);
    setText(`Attack ${playerAttack()} · Defense ${playerDefense()} · Crit ${Math.round(playerCritChance() * 100)}% · Dodge ${Math.round(playerDodgeChance() * 100)}%`);
    setActions([{ label: "Back", onClick: back, kind: "neutral" }]);
}

function sellGear(uid: number, back: BackFn): void {
    const piece = removeGear(uid);
    if (!piece) return;
    const value = sellValue(piece.id);
    changeGold(value);
    fx.gold(value);
    sfx.play("coin");
    render();
    inventoryScreen(back);
    setText(`You sell the ${itemDef(piece.id).name} for ${value} gold.`);
}

function sellConsumable(id: string, back: BackFn): void {
    if (!takeFromBag(id)) return;
    const value = sellValue(id);
    changeGold(value);
    fx.gold(value);
    sfx.play("coin");
    render();
    inventoryScreen(back);
    setText(`You sell a ${itemDef(id).name} for ${value} gold.`);
}

function useConsumableOutOfCombat(id: string, back: BackFn): void {
    const def = itemDef(id);
    if (def.combatOnly || !takeFromBag(id)) return;
    let message = `You use a ${def.name}.`;
    if (def.heal) {
        const before = player.health;
        changeHealth(def.heal);
        message = `You drink the ${def.name} and recover ${player.health - before} health.`;
    } else if (def.cure) {
        message = `You take the ${def.name}. Nothing to cure right now, but you feel cleansed.`;
    }
    render();
    inventoryScreen(back);
    setText(message);
}

// ---- World ----

function worldMap(): void {
    hideInventory();
    clearLog();
    setText("The road forks at the edge of town. Each path leads somewhere worse than the last.");
    showListPanel([{
        title: "Destinations",
        rows: ZONES.map((zone): ListRow => {
            const boss = MONSTERS[zone.boss];
            const unlocked = zoneUnlocked(zone);
            return {
                title: zone.name,
                tags: [
                    { text: unlocked ? `Levels ${zone.minLevel}+` : `Requires level ${zone.minLevel}` },
                    ...(player.bossesDefeated[zone.boss] ? [{ text: `${boss.name} slain`, kind: "equipped" }] : [])
                ],
                desc: zone.desc,
                locked: !unlocked,
                buttons: [{ label: unlocked ? "Travel" : "Locked", disabled: !unlocked, onClick: () => zoneScreen(zone.id) }]
            };
        })
    }]);
    setActions([{ label: "Back to Town Square", onClick: town, kind: "neutral" }]);
}

export function zoneScreen(zoneId: string): void {
    const zone = ZONES.find(z => z.id === zoneId);
    if (!zone || !zoneUnlocked(zone)) return worldMap();
    setBattle(null);
    hideInventory();
    render();
    saveGame();
    const boss = MONSTERS[zone.boss];
    const roster = zone.enemies.map(e => `${MONSTERS[e.id].name} (Lv ${MONSTERS[e.id].level})`).join(", ");
    setText(`${zone.name}. ${zone.desc} You might run into: ${roster}.`);
    const bossDone = Boolean(player.bossesDefeated[zone.boss]);
    setActions([
        { label: "Explore", hint: "Random encounter", onClick: () => startBattle(pickEncounter(zone), zone.id), kind: "danger" },
        {
            label: boss.final ? `Face ${boss.name}` : `Challenge ${boss.name}`,
            hint: `Level ${boss.level} ${boss.final ? "final boss" : "boss"}${bossDone ? " · already slain" : ""}`,
            onClick: () => startBattle(zone.boss, zone.id),
            kind: "danger"
        },
        { label: "Open Inventory", hint: "Heal up before the next fight", onClick: () => inventoryScreen(() => zoneScreen(zoneId)) },
        { label: "Back to the Map", onClick: worldMap, kind: "neutral" },
        { label: "Back to Town Square", onClick: town, kind: "neutral" }
    ]);
}

export function easterEgg(): void {
    setText("You find a secret hideout. Pick a number. Ten numbers between 0 and 9 will be drawn; if yours is among them you win 100 gold, otherwise you lose 30 health.");
    setActions([
        { label: "Pick 3", onClick: () => pickNumber(3) },
        { label: "Pick 9", onClick: () => pickNumber(9) },
        { label: "Back to Town Square", onClick: town, kind: "neutral" }
    ]);
}

function pickNumber(choice: number): void {
    const drawn = Array.from({ length: 10 }, () => Math.floor(Math.random() * 10));
    let message = `You picked ${choice}. The draw: ${drawn.join(", ")}. `;
    if (drawn.includes(choice)) {
        changeGold(100);
        fx.gold(100);
        sfx.play("coin");
        message += "Right! You win 100 gold.";
    } else {
        changeHealth(-30);
        message += "Wrong! You lose 30 health.";
    }
    render();
    setText(message);
    if (player.health <= 0) {
        lose();
        return;
    }
    setActions([{ label: "Back to Town Square", onClick: town }]);
}

// ---- Victory / New Game+ ----

export function victoryScreen(): void {
    const ng = player.ngPlus;
    saveGame();
    setText(`The Dragon is dead. ${ng > 0 ? `That was New Game+${ng}. ` : ""}The town will sing about this for a hundred years.`);
    showPanelHtml(summaryHtml(runSummary()));
    setActions([
        { label: `Start New Game+${ng + 1}`, hint: "Keep your level, gear and gold. Enemies hit harder and drop more.", onClick: startNewGamePlus, kind: "danger" },
        { label: "Keep exploring", hint: "Wander the world as a legend", onClick: town },
        { label: "Start Fresh", hint: "Reset everything", onClick: startNewGame, kind: "neutral" }
    ]);
}

function startNewGamePlus(): void {
    player.ngPlus++;
    player.bossesDefeated = {};
    player.health = player.maxHealth;
    town();
    setText(`New Game+${player.ngPlus}. The world remembers you, and it has sharpened its teeth: enemies have ${Math.round((Math.pow(NG_PLUS.health, player.ngPlus) - 1) * 100)}% more health and ${Math.round((Math.pow(NG_PLUS.attack, player.ngPlus) - 1) * 100)}% more attack.`);
}

// ---- Death ----

export function deathScreen(): void {
    const summary = runSummary();
    const canReload = hasSave();
    setText('You died so uhm... "Game Over". ' + (canReload ? "Your last autosave is waiting in town." : ""));
    showPanelHtml(summaryHtml(summary));
    setActions([
        ...(canReload ? [{ label: "Return to last save", hint: "Back to town; you lose anything gained since", onClick: reloadAfterDeath, kind: "danger" } as Action] : []),
        { label: "Start Over", hint: "A fresh hero, a fresh save", onClick: startNewGame, kind: canReload ? "neutral" : "danger" }
    ]);
}

function reloadAfterDeath(): void {
    const deaths = player.deaths;
    if (!loadGame()) return startNewGame();
    player.deaths = Math.max(player.deaths, deaths);
    player.health = Math.max(player.health, Math.round(player.maxHealth * 0.5));
    town();
    setText(`You wake in the inn with a pounding head and half your health. Death count: ${player.deaths}.`);
}

// ---- Boot ----

titleScreen();
