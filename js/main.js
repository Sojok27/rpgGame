// Screens outside of combat and game bootstrap.

function runSummary() {
    return [
        ["Level", String(player.level)],
        ["Kills", String(player.kills)],
        ["Bosses slain", String(Object.keys(player.bossesDefeated).length)],
        ["Gold", String(player.gold)],
        ["Deaths", String(player.deaths)],
        ...(player.ngPlus ? [["New Game+", String(player.ngPlus)]] : [])
    ];
}

// ---- Title ----

function titleScreen() {
    battle = null;
    sfx.music("title");
    clearLog();
    const saved = hasSave();
    // Show the saved hero in the HUD rather than a fresh level 1 stand-in.
    if (!player && !(saved && loadGame())) newPlayer();
    render();
    setText("A dragon sleeps under the mountain, and the town below has stopped pretending it will stay asleep.");
    showPanelHtml(`<div class="title-card">
        <p>Arm yourself at the market, learn the five wilds and what hunts in them, and when you are strong enough, climb to the lair.
        The Dragon changes as it bleeds. Watch for its breath.</p>
        <p class="controls">Walk with the arrow keys or WASD, or hold a finger or the mouse where you want to go. Press E to use what is in front of you. Click an action or press its number key (1-9). M toggles sound, N toggles music. Progress autosaves whenever you are safely out of combat.</p>
    </div>`);
    setActions([
        ...(saved ? [{ label: "Continue", hint: "Resume your last autosave", onClick: continueGame }] : []),
        { label: saved ? "New Game" : "Begin", hint: saved ? "Overwrites your save" : "Start your journey", onClick: saved ? () => confirmNewGame(titleScreen) : startNewGame, kind: saved ? "danger" : "" },
        { label: "Credits", hint: "The artists behind the pictures", onClick: creditsScreen, kind: "neutral" }
    ]);
}

/** Erasing a save is permanent, so it always takes a second, deliberate choice. */
function confirmNewGame(back) {
    hideInventory();
    setText(`Start over? Your saved hero (level ${player.level}, ${player.gold} gold) will be erased for good.`);
    setActions([
        { label: "Keep my save", hint: "Go back", onClick: back, kind: "neutral" },
        { label: "Erase and start over", hint: "This cannot be undone", onClick: startNewGame, kind: "danger" }
    ]);
}

function continueGame() {
    world.reset();
    if (!loadGame()) {
        startNewGame();
        setText("Your save could not be read, so a new journey begins.");
        return;
    }
    town();
    setText(`Welcome back. Level ${player.level}, ${player.gold} gold${player.ngPlus ? `, New Game+${player.ngPlus}` : ""}. The town is as you left it.`);
}

function startNewGame() {
    deleteSave();
    world.reset();
    newPlayer();
    town();
}

// ---- Town ----

function town() {
    battle = null;
    sfx.music("town");
    clearLog();
    hideInventory();
    render();
    announceAchievements(checkAchievements());
    const saved = saveGame();
    setText("You stand in the town square. Merchants call out their wares and the cave looms in the distance." + (saved ? " (Progress saved.)" : ""));
    if (world.enter("town")) return;
    townMenu();
}

/** Every town service as a plain list, for keyboards and for when the map cannot run. */
function townMenu() {
    setActions([
        { label: "Visit the Market", hint: "Blacksmith, trinkets and potions", onClick: goStore },
        { label: "Open Inventory", hint: "Equip gear, use potions, sell items", onClick: () => inventoryScreen(town) },
        { label: "Rest at the Inn", hint: `Full heal for ${innPrice(player.level)} gold`, onClick: restAtInn, disabled: player.health >= player.maxHealth },
        { label: "Bounty Board", hint: bountyHint(), onClick: bountyBoard },
        { label: perkPoints() ? `Hero (${perkPoints()} perk point${perkPoints() === 1 ? "" : "s"})` : "Hero", hint: "Perks and achievements", onClick: () => heroScreen(town) },
        { label: "Set Out", hint: "Choose where to venture", onClick: worldMap, kind: "danger" },
        { label: "Title Screen", hint: "Save and return to the title", onClick: titleScreen, kind: "neutral" },
        ...(world.available() ? [{ label: "Back to the square", onClick: town, kind: "neutral" }] : [])
    ]);
}

function restAtInn() {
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

// ---- Walking around (js/world.js draws the maps) ----

/** The actions offered beside a map while the hero is walking. */
function exploreActions(mapName) {
    const zone = ZONES.find(z => z.map === mapName);
    const back = zone ? () => zoneScreen(zone.id) : town;
    return [
        { label: "Inventory", hint: "Equip gear, use potions", onClick: () => inventoryScreen(back) },
        { label: perkPoints() ? `Hero (${perkPoints()} perk point${perkPoints() === 1 ? "" : "s"})` : "Hero", hint: "Perks and achievements", onClick: () => heroScreen(back) },
        { label: "Map", hint: "See the world and travel", onClick: () => worldMap(zone && zone.id) },
        ...(mapName === "town" ? [
            { label: "Town menu", hint: "Every service as a list", onClick: townMenuScreen, kind: "neutral" },
            { label: "Title Screen", hint: "Save and return to the title", onClick: titleScreen, kind: "neutral" }
        ] : [])
    ];
}

function townMenuScreen() {
    setText("You look around the square and decide where to go.");
    townMenu();
}

const spoken = {};   // townsfolk id -> how many lines they have said

/** What happens when the hero uses a door, person or exit. Actions are named in the map files. */
function runWorldAction(action) {
    const [verb, id] = action.split(":");
    switch (verb) {
        case "shop": return shopScreen(id);
        case "inn": return innScreen();
        case "bounties": return bountyBoard();
        case "map": return worldMap();
        case "town": return town();
        case "zone": return zoneScreen(id);
        case "talk": {
            const { lines } = TOWNSFOLK[id];
            spoken[id] = (spoken[id] || 0) + 1;
            return setText(lines[(spoken[id] - 1) % lines.length]);
        }
        case "boss": {
            const zone = ZONES.find(z => z.boss === id);
            const beaten = player.bossesDefeated[id];
            setText(`${MONSTERS[id].name}, level ${MONSTERS[id].level}. Once this starts there is no running away.${beaten ? " You have beaten it before, so the rewards will be smaller." : ""}`);
            return setActions([
                { label: `Fight ${MONSTERS[id].name}`, hint: "Bosses cannot be escaped", onClick: () => startBattle(id, zone.id), kind: "danger" },
                { label: "Step back", onClick: () => zoneScreen(zone.id), kind: "neutral" }
            ]);
        }
    }
}

function innScreen() {
    const price = innPrice(player.level);
    const rested = player.health >= player.maxHealth;
    setText(rested ? "The common room is warm and loud. You feel fine already, so the innkeeper does not try to sell you a bed." : `The common room is warm and loud. A bed costs ${price} gold.`);
    setActions([
        { label: "Rest", hint: `Full heal for ${price} gold`, onClick: restAtInn, disabled: rested || player.gold < price },
        { label: "Back outside", onClick: town, kind: "neutral" }
    ]);
}

// ---- Credits ----

function creditsScreen() {
    showListPanel([{ title: "Art and software", rows: CREDITS.map(([title, desc, licence]) => ({ title, desc, tags: [{ text: licence }] })) }]);
    setText("Dragon's Reckoning uses art shared by these people. Tints and layering were added for this game. Full notes are in img/CREDITS.md.");
    setActions([{ label: "Back", onClick: titleScreen, kind: "neutral" }]);
}

// ---- Store ----

function goStore() {
    hideInventory();
    setText("The market is busy. A blacksmith hammers at an anvil, a hooded trader fiddles with trinkets, and the apothecary's shelves glow with potions.");
    setActions([
        { label: "Blacksmith", hint: "Weapons and armor", onClick: () => shopScreen("blacksmith") },
        { label: "Trinket Trader", hint: "Accessories with passive bonuses", onClick: () => shopScreen("trinkets") },
        { label: "Apothecary", hint: "Potions and consumables", onClick: () => shopScreen("apothecary") },
        { label: "Back to Town Square", onClick: town, kind: "neutral" }
    ]);
}

const SHOPS = {
    blacksmith: { title: "Blacksmith", types: ["weapon", "armor"], text: "The blacksmith wipes soot from his brow. \"Steel for every purse, if the purse is heavy enough.\"" },
    trinkets: { title: "Trinket Trader", types: ["accessory"], text: "\"Charms, rings, boots that remember how to run. One at a time, though. Magic quarrels.\"" },
    apothecary: { title: "Apothecary", types: ["consumable"], text: "Bottles clink as the apothecary turns. \"Drink before you bleed out, not after.\"" }
};

function shopScreen(shopId) {
    const shop = SHOPS[shopId];
    setText(shop.text);
    const sections = shop.types.map(type => ({
        title: type === "consumable" ? "Potions & Supplies" : type.charAt(0).toUpperCase() + type.slice(1) + "s",
        rows: storeStock(type).map(item => ({
            title: item.name,
            tags: [
                { text: `${item.price} gold`, kind: "price" },
                ...(item.unlocked ? [] : [{ text: item.lockReason }]),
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
    if (shopId === "blacksmith") {
        sections.push({
            title: "Repairs",
            empty: "Nothing of yours needs mending.",
            rows: player.gear.filter(piece => repairCost(piece) > 0).map(piece => {
                const view = gearView(piece);
                const cost = repairCost(piece);
                return {
                    title: view.name,
                    tags: [...rarityTags(piece), { text: `${piece.durability} / ${view.maxDurability} uses` }, { text: `${cost} gold`, kind: "price" }],
                    desc: "Restore to full durability.",
                    buttons: [{ label: "Repair", disabled: player.gold < cost, onClick: () => repairAtSmith(piece.uid, shopId) }]
                };
            })
        });
    }
    showListPanel(sections);
    setActions([
        { label: "Sell items", hint: "Open your inventory", onClick: () => inventoryScreen(() => shopScreen(shopId)) },
        { label: "Back to Market", onClick: goStore, kind: "neutral" },
        { label: "Back to Town Square", onClick: town, kind: "neutral" }
    ]);
}

function rarityTags(piece) {
    const rarity = RARITIES[piece.rarity];
    return rarity ? [{ text: rarity.name, kind: piece.rarity }] : [];
}

function repairAtSmith(uid, shopId) {
    const piece = gearByUid(uid);
    const cost = repairGear(uid);
    if (!cost) return;
    fx.gold(-cost);
    sfx.play("equip");
    render();
    shopScreen(shopId);
    setText(`The blacksmith hands back your ${gearView(piece).name}, good as new, for ${cost} gold.`);
}

function buyItem(id, shopId) {
    const def = itemDef(id);
    if (!itemUnlocked(def) || player.gold < def.price) return;
    if (def.type !== "consumable" && ownsGear(id)) return;
    changeGold(-def.price);
    fx.gold(-def.price);
    sfx.play(def.type === "consumable" ? "coin" : "equip");
    let message;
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

function inventoryScreen(back = town) {
    // Guard against being wired directly as a click handler, which would pass the event as `back`.
    if (typeof back !== "function") back = town;
    const slotRows = SLOT_TYPES.map(slot => {
        const item = equipped(slot);
        return {
            title: `${slot.charAt(0).toUpperCase() + slot.slice(1)}: ${item ? item.name : "none"}`,
            desc: item ? [itemStatText(item), item.desc].filter(Boolean).join(" — ") : "Nothing equipped.",
            tags: item ? [...rarityTags(item), ...(Number.isFinite(item.durability) ? [{ text: `${item.durability} uses left` }] : [])] : [],
            buttons: item && item.price > 0 ? [{ label: "Unequip", disabled: false, onClick: () => { unequipItem(slot); render(); inventoryScreen(back); } }] : []
        };
    });

    const gearRows = player.gear
        .filter(piece => !SLOT_TYPES.some(slot => player.equipment[slot] === piece.uid))
        .map(piece => {
            const def = gearView(piece);
            return {
                title: def.name,
                desc: [itemStatText(def), compareText(def), def.desc].filter(Boolean).join(" — "),
                tags: [...rarityTags(piece), { text: def.type }],
                buttons: [
                    { label: "Equip", onClick: () => { equipItem(piece.uid); sfx.play("equip"); render(); inventoryScreen(back); } },
                    { label: `Sell (+${gearSellValue(piece)})`, kind: "sell", disabled: def.price === 0, onClick: () => sellGear(piece.uid, back) }
                ]
            };
        });

    const bagRows = bagEntries().map(item => ({
        title: item.name,
        tags: [{ text: `x${item.qty}` }],
        desc: item.desc,
        buttons: [
            { label: "Use", disabled: Boolean(item.combatOnly) || !item.heal || player.health >= player.maxHealth, onClick: () => useConsumableOutOfCombat(item.id, back) },
            { label: `Sell (+${sellValue(item.id)})`, kind: "sell", onClick: () => sellConsumable(item.id, back) }
        ]
    }));

    showListPanel([
        { title: "Equipped", rows: slotRows },
        { title: "Pack", rows: gearRows, empty: "No spare gear." },
        { title: "Bag", rows: bagRows, empty: "No consumables. The apothecary sells potions." },
        {
            title: "Skills",
            rows: SKILL_ORDER.map(id => ({
                title: SKILLS[id].name,
                tags: [{ text: `${SKILLS[id].cost} focus` }, ...(skillUnlocked(id) ? [] : [{ text: `Unlocks at level ${SKILLS[id].level}` }])],
                desc: SKILLS[id].desc,
                locked: !skillUnlocked(id)
            }))
        }
    ]);
    setText(`Attack ${playerAttack()} · Defense ${playerDefense()} · Crit ${Math.round(playerCritChance() * 100)}% · Dodge ${Math.round(playerDodgeChance() * 100)}%`);
    setActions([{ label: "Back", onClick: back, kind: "neutral" }]);
}

/** "+7 power vs equipped" for a piece of gear in the pack. */
function compareText(view) {
    const current = equipped(view.type);
    const stat = view.type === "weapon" ? "power" : view.type === "armor" ? "defense" : null;
    if (!stat) return "";
    const diff = (view[stat] || 0) - (current ? current[stat] || 0 : 0);
    if (diff === 0) return "same as equipped";
    return `${diff > 0 ? "+" : ""}${diff} ${stat} vs equipped`;
}

function sellGear(uid, back) {
    const owned = gearByUid(uid);
    if (!owned) return;
    const value = gearSellValue(owned);
    const piece = removeGear(uid);
    changeGold(value);
    fx.gold(value);
    sfx.play("coin");
    render();
    inventoryScreen(back);
    setText(`You sell the ${gearView(piece).name} for ${value} gold.`);
}

function sellConsumable(id, back) {
    if (!takeFromBag(id)) return;
    const value = sellValue(id);
    changeGold(value);
    fx.gold(value);
    sfx.play("coin");
    render();
    inventoryScreen(back);
    setText(`You sell a ${itemDef(id).name} for ${value} gold.`);
}

function useConsumableOutOfCombat(id, back) {
    const def = itemDef(id);
    // Only healing does anything outside a fight; statuses never leave combat.
    if (def.combatOnly || !def.heal || player.health >= player.maxHealth || !takeFromBag(id)) return;
    const before = player.health;
    changeHealth(def.heal);
    const message = `You drink the ${def.name} and recover ${player.health - before} health.`;
    render();
    inventoryScreen(back);
    setText(message);
}

// ---- World ----

/** The world map. `here` is the zone it was opened from, if the hero is still standing in one. */
function worldMap(here) {
    if (!ZONES.some(z => z.id === here)) here = null;   // buttons pass their click event
    sfx.music("wild");
    hideInventory();
    clearLog();
    setText(here ? `You unfold your map. You are in the ${placeName(here)}.` : "The road forks at the edge of town. Each path leads somewhere worse than the last.");

    const order = ["town", ...ZONES.map(z => z.id)];
    const road = order.map(id => MAP_NODES[id].join(",")).join(" ");
    const nodes = ZONES.map(zone => {
        const [x, y] = MAP_NODES[zone.id];
        const open = zoneUnlocked(zone);
        const done = Boolean(player.bossesDefeated[zone.boss]);
        return `<g class="map-node${open ? "" : " locked"}${done ? " done" : ""}${zone.id === here ? " here" : ""}" data-zone="${zone.id}" transform="translate(${x} ${y})">
            <circle r="27"/><text class="map-glyph" y="2">${open ? ZONE_GLYPHS[zone.id] : "🔒"}</text>
            <text class="map-label" y="46">${escapeHtml(zone.name)}</text>
            <text class="map-sub" y="60">${escapeHtml(zone.id === here ? "you are here" : open ? (done ? "boss slain" : `level ${zone.minLevel}+`) : zoneLockReason(zone))}</text></g>`;
    }).join("");
    const [tx, ty] = MAP_NODES.town;
    showPanelHtml(`<div class="map-wrap"><svg class="world-map" viewBox="0 0 600 300" role="img" aria-label="World map">
        <path class="map-ridge" d="M0 300 L0 210 L70 150 L130 200 L210 90 L290 190 L360 60 L430 150 L500 30 L560 110 L600 70 L600 300 Z"/>
        <polyline class="map-road" points="${road}"/>
        <g class="map-node town" transform="translate(${tx} ${ty})"><circle r="24"/><text class="map-glyph" y="2">${ZONE_GLYPHS.town}</text><text class="map-label" y="42">Town</text></g>
        ${nodes}</svg></div>`);
    // The map is clickable; the action buttons below offer the same choices for keyboards.
    document.querySelectorAll("#inventory .map-node[data-zone]").forEach(node => {
        node.onclick = () => { if (!node.classList.contains("locked")) { sfx.play("click"); zoneScreen(node.dataset.zone); } };
    });

    setActions([
        ...(here ? [{ label: "Close the map", hint: "Carry on where you were", onClick: () => zoneScreen(here), kind: "neutral" }] : []),
        ...ZONES.filter(zone => zone.id !== here).map(zone => {
            const reason = zoneLockReason(zone);
            return {
                label: zone.name,
                hint: reason || `${MONSTERS[zone.boss].name}${player.bossesDefeated[zone.boss] ? " slain" : " waits here"} · level ${zone.minLevel}+`,
                disabled: Boolean(reason),
                onClick: () => zoneScreen(zone.id),
                kind: "danger"
            };
        }),
        { label: "Back to Town Square", onClick: town, kind: "neutral" }
    ]);
}

function zoneScreen(zoneId) {
    const zone = ZONES.find(z => z.id === zoneId);
    if (!zone || !zoneUnlocked(zone)) return worldMap();
    battle = null;
    sfx.music("wild");
    hideInventory();
    render();
    saveGame();
    const boss = MONSTERS[zone.boss];
    const roster = zone.enemies.map(e => `${MONSTERS[e.id].name} (Lv ${MONSTERS[e.id].level})`).join(", ");
    setText(`${zone.name}. ${zone.desc} You might run into: ${roster}.`);
    battlers.preload(["hero", ...zone.enemies.map(e => e.id), zone.boss, ...(boss.final ? ["drake_whelp"] : [])], zone.id);
    if (zone.map && world.enter(zone.map)) return;
    const bossDone = Boolean(player.bossesDefeated[zone.boss]);
    setActions([
        { label: "Explore", hint: "A fight, most likely. Sometimes something else.", onClick: () => explore(zone), kind: "danger" },
        {
            label: boss.final ? `Face ${boss.name}` : `Challenge ${boss.name}`,
            hint: `Level ${boss.level} ${boss.final ? "final boss" : "boss"}${bossDone ? " · already slain, smaller rewards" : ""}`,
            onClick: () => startBattle(zone.boss, zone.id),
            kind: "danger"
        },
        { label: "Open Inventory", hint: "Heal up before the next fight", onClick: () => inventoryScreen(() => zoneScreen(zoneId)) },
        { label: "Back to the Map", onClick: worldMap, kind: "neutral" },
        { label: "Back to Town Square", onClick: town, kind: "neutral" }
    ]);
}

/** After a zone's boss falls: go to town or stay. Without an answer, the hero is taken to town. */
function bossFallenScreen(bossId, zoneId) {
    const boss = MONSTERS[bossId].name, place = placeName(zoneId);
    const townHint = seconds => `Automatic in ${seconds} s`;   // on phones the buttons cover the panel
    const goTown = () => { town(); setText(`With the ${boss} beaten, you make your way back to the town square.`); };
    setText(`Victory! The ${boss} is beaten. Head back to town, or stay in the ${place}?`);
    showPanelHtml(`<div class="title-card town-countdown"><h2>${escapeHtml(boss)} defeated</h2>
        <p>Returning to town in <strong id="townCountdown">${BOSS_TOWN_SECONDS}</strong> seconds unless you choose.</p></div>`);
    setActions([
        { label: "Stay and continue", hint: `Keep exploring the ${place}`, onClick: () => zoneScreen(zoneId), kind: "danger" },
        { label: "Move to town", hint: townHint(BOSS_TOWN_SECONDS), onClick: goTown },
        ...(perkPoints() > 0 ? [{ label: "Spend perk points", hint: `${perkPoints()} to spend, then choose`, onClick: () => heroScreen(() => bossFallenScreen(bossId, zoneId)) }] : [])
    ]);
    const screen = screenSerial;
    let left = BOSS_TOWN_SECONDS;
    const tick = () => {
        if (screen !== screenSerial) return;   // the player has chosen
        if (--left <= 0) return goTown();
        document.querySelector("#townCountdown").textContent = left;
        document.querySelectorAll("#actions .action-hint")[1].textContent = townHint(left);
        setTimeout(tick, 1000);
    };
    setTimeout(tick, 1000);
}

const EGG_DRAWS = 4;   // about a 1 in 3 chance to win, so the gamble is a real one

let eggBack = town;   // where the hideout sends you when you are done

function easterEgg(back = town) {
    eggBack = typeof back === "function" ? back : town;
    setText(`You find a secret hideout. Pick a number. ${EGG_DRAWS} numbers between 0 and 9 will be drawn; if yours is among them you win 100 gold, otherwise you lose 30 health.`);
    const offered = [];
    while (offered.length < 3) {
        const n = Math.floor(Math.random() * 10);
        if (!offered.includes(n)) offered.push(n);
    }
    setActions([
        ...offered.sort((a, b) => a - b).map(n => ({ label: `Pick ${n}`, onClick: () => pickNumber(n) })),
        { label: "Walk away", onClick: eggBack, kind: "neutral" }
    ]);
}

function pickNumber(choice) {
    const drawn = Array.from({ length: EGG_DRAWS }, () => Math.floor(Math.random() * 10));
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
    setActions([{ label: "Continue", onClick: eggBack }]);
}

// ---- Victory / New Game+ ----

function victoryScreen() {
    const ng = player.ngPlus;
    sfx.music("town");
    saveGame();
    setText(`The Dragon is dead. ${ng > 0 ? `That was New Game+${ng}. ` : ""}The town will sing about this for a hundred years.`);
    showPanelHtml(summaryHtml(runSummary()));
    setActions([
        { label: `Start New Game+${ng + 1}`, hint: "Keep your level, gear and gold. Enemies hit harder and drop more.", onClick: startNewGamePlus, kind: "danger" },
        { label: "Move to town", hint: "Wander the world as a legend", onClick: town },
        { label: "Stay and continue", hint: "Keep exploring the Dragon's Lair", onClick: () => zoneScreen("lair") },
        { label: "Start Fresh", hint: "Reset everything", onClick: () => confirmNewGame(victoryScreen), kind: "neutral" }
    ]);
}

function startNewGamePlus() {
    player.ngPlus++;
    player.bossesDefeated = {};
    player.quests.active = [];
    player.quests.board = [];
    player.health = player.maxHealth;
    town();
    setText(`New Game+${player.ngPlus}. Elite enemies now roam the wilds, and the market has new stock for heroes of level ${TIER_UNLOCK_LEVEL[5]}. The world has sharpened its teeth: enemies have ${Math.round((Math.pow(NG_PLUS.health, player.ngPlus) - 1) * 100)}% more health and ${Math.round((Math.pow(NG_PLUS.attack, player.ngPlus) - 1) * 100)}% more attack.`);
}

// ---- Death ----

function deathScreen() {
    const summary = runSummary();
    const canReload = hasSave();
    setText("You have fallen. " + (canReload ? "The innkeeper's sons can still drag you back to town, for a price." : "There is no one left to carry you home."));
    showPanelHtml(summaryHtml(summary));
    setActions([
        ...(canReload ? [{ label: "Return to last save", hint: `Wake at the inn; lose ${Math.round(DEATH_GOLD_LOSS * 100)}% of your gold`, onClick: reloadAfterDeath, kind: "danger" }] : []),
        { label: "Start Over", hint: "A fresh hero, a fresh save", onClick: canReload ? () => confirmNewGame(deathScreen) : startNewGame, kind: canReload ? "neutral" : "danger" }
    ]);
}

const DEATH_GOLD_LOSS = 0.2;      // share of your saved gold that a death costs
const DEATH_MIN_HEALTH = 0.25;    // you never wake with less than this share of max health

function reloadAfterDeath() {
    const deaths = player.deaths;
    world.reset();
    if (!loadGame()) return startNewGame();
    player.deaths = Math.max(player.deaths, deaths);
    const lost = Math.floor(player.gold * DEATH_GOLD_LOSS);
    changeGold(-lost);
    player.health = Math.max(player.health, Math.round(player.maxHealth * DEATH_MIN_HEALTH));
    town();
    setText(`You wake in the inn with a pounding head${lost ? ` and a purse ${lost} gold lighter` : ""}. Death count: ${player.deaths}.`);
}

function restart() {
    startNewGame();
}

titleScreen();

// ---- Exploration events ----

function explore(zone) {
    if (Math.random() < EVENT_CHANCE) return zoneEvent(zone, pickWeighted(EVENT_WEIGHTS));
    startBattle(pickEncounter(zone), zone.id);
}

/** onUsed: called once the hero has spent the event, so a map can mark it as used up. */
function zoneEvent(zone, kind, onUsed = () => {}) {
    const back = () => zoneScreen(zone.id);
    const tier = ZONES.indexOf(zone);   // 0 for the Cave, 4 for the Lair
    const done = message => {
        onUsed();
        render();
        setText(message);
        setActions([{ label: "Continue", onClick: back }]);
    };
    const leave = { label: "Move on", onClick: back, kind: "neutral" };
    hideInventory();
    clearLog();

    if (kind === "hideout") { onUsed(); return easterEgg(back); }

    if (kind === "chest") {
        setText("Half-buried in the dirt sits an iron-bound chest. The lock has rusted through. So, perhaps, has whatever guards it.");
        return setActions([{
            label: "Open the chest", hint: "Treasure, probably", kind: "danger", onClick: () => {
                const roll = Math.random();
                if (roll < 0.3) {
                    const damage = Math.min(player.health - 1, Math.round(player.maxHealth * 0.12));
                    if (damage > 0) changeHealth(-damage);
                    return done(`A needle springs from the lock! You lose ${Math.max(0, damage)} health, and the chest is empty.`);
                }
                if (roll < 0.65) {
                    const gold = rewardGold(30 * (tier + 1));
                    changeGold(gold);
                    fx.gold(gold);
                    sfx.play("coin");
                    return done(`Coins, loose and uncounted. You pocket ${gold} gold.`);
                }
                const potion = tier === 0 ? "potion_s" : tier <= 2 ? "potion_m" : "potion_l";
                addToBag(potion, 2);
                sfx.play("equip");
                done(`Wrapped in oilcloth: two ${itemDef(potion).name}s. Someone meant to come back for these.`);
            }
        }, leave]);
    }

    if (kind === "shrine") {
        const cost = 15 * (tier + 1);
        setText("A small stone shrine, older than the road. Someone still leaves flowers here.");
        return setActions([
            {
                label: "Pray", hint: `Recover ${Math.round(player.maxHealth * 0.35)} health`, disabled: player.health >= player.maxHealth, onClick: () => {
                    const before = player.health;
                    changeHealth(Math.round(player.maxHealth * 0.35));
                    done(`Warmth settles over you. You recover ${player.health - before} health.`);
                }
            },
            {
                label: `Leave an offering (${cost} gold)`, hint: "Begin your next fight with full focus", disabled: player.gold < cost || player.blessing, onClick: () => {
                    changeGold(-cost);
                    fx.gold(-cost);
                    player.blessing = true;
                    sfx.play("heal");
                    done("The flowers stir though there is no wind. You will begin your next fight with full focus.");
                }
            },
            leave
        ]);
    }

    if (kind === "campfire") {
        const piece = gearByUid(player.equipment.weapon);
        const view = piece ? gearView(piece) : null;
        const canSharpen = Boolean(view && Number.isFinite(view.maxDurability) && piece.durability < view.maxDurability);
        setText("An abandoned campfire, still warm. Whoever lit it left in a hurry.");
        return setActions([
            {
                label: "Rest a while", hint: `Recover ${Math.round(player.maxHealth * 0.2)} health`, disabled: player.health >= player.maxHealth, onClick: () => {
                    const before = player.health;
                    changeHealth(Math.round(player.maxHealth * 0.2));
                    done(`You sit until the embers dim and recover ${player.health - before} health.`);
                }
            },
            {
                label: "Tend your weapon", hint: canSharpen ? "Restore 8 uses" : "Nothing to mend", disabled: !canSharpen, onClick: () => {
                    piece.durability = Math.min(view.maxDurability, piece.durability + 8);
                    sfx.play("equip");
                    done(`You work the edge of your ${view.name} against a flat stone. It has ${piece.durability} uses left.`);
                }
            },
            leave
        ]);
    }

    // merchant: he packs up after one visit, whether or not anything was bought
    onUsed();
    const gearId = pickGearId(zone.minLevel + 2);
    const rarity = pickWeighted([["fine", 0.6], ["rare", 0.4]]);
    const gear = gearId ? gearView({ id: gearId, rarity, durability: itemDef(gearId).durability ?? null }) : null;
    const gearPrice = gear ? Math.round(gear.price * 0.8) : 0;
    const potion = tier <= 1 ? "potion_m" : "potion_l";
    const potionPrice = Math.round(itemDef(potion).price * 0.75);
    setText("A peddler with a pack taller than he is waves you over. \"Fair prices! Fairer than the market, anyway.\"");
    const offers = () => setActions([
        ...(gear ? [{
            label: `Buy ${gear.name} (${gearPrice} gold)`, hint: itemStatText(gear), disabled: player.gold < gearPrice || merchantSold, onClick: () => {
                changeGold(-gearPrice);
                fx.gold(-gearPrice);
                addGear(gearId, rarity);
                merchantSold = true;
                sfx.play("equip");
                render();
                setText(`The ${gear.name} is yours. It is in your pack.`);
                offers();
            }
        }] : []),
        {
            label: `Buy ${itemDef(potion).name} (${potionPrice} gold)`, hint: itemDef(potion).desc, disabled: player.gold < potionPrice, onClick: () => {
                changeGold(-potionPrice);
                fx.gold(-potionPrice);
                addToBag(potion);
                sfx.play("coin");
                render();
                setText(`You buy a ${itemDef(potion).name}. You now carry ${player.bag[potion]}.`);
                offers();
            }
        },
        leave
    ]);
    let merchantSold = false;
    offers();
}

// ---- Bounty board ----

function bountyHint() {
    const active = player.quests.active.length;
    const ready = player.quests.active.filter(b => b.have >= b.need).length;
    if (ready) return ready === 1 ? "1 reward to collect" : ready + " rewards to collect";
    if (active) return active === 1 ? "1 bounty in progress" : active + " bounties in progress";
    return "Paid work for a sharp blade";
}

function bountyLabel(b) {
    return `Slay ${b.need} × ${MONSTERS[b.target].name}`;
}

function bountyBoard() {
    refreshBoard();
    const q = player.quests;
    const where = id => (ZONES.find(z => z.enemies.some(e => e.id === id)) || {}).name || "the wilds";
    showListPanel([
        {
            title: "Your bounties",
            empty: "You have taken no work. Pick something below.",
            rows: q.active.map((b, i) => ({
                title: bountyLabel(b),
                tags: [{ text: `${b.have} / ${b.need}`, kind: b.have >= b.need ? "equipped" : "" }, { text: `${b.gold} gold`, kind: "price" }, { text: `${b.xp} XP` }],
                desc: `Found in ${where(b.target)}.`,
                equipped: b.have >= b.need,
                buttons: [{ label: "Collect", disabled: b.have < b.need, onClick: () => collectBounty(i) }]
            }))
        },
        {
            title: "Posted work",
            empty: "Nothing posted. Unlock more of the world.",
            rows: q.board.map((b, i) => ({
                title: bountyLabel(b),
                tags: [{ text: `${b.gold} gold`, kind: "price" }, { text: `${b.xp} XP` }],
                desc: `Found in ${where(b.target)}.`,
                buttons: [{ label: "Accept", disabled: q.active.length >= QUESTS.maxActive, onClick: () => { acceptBounty(i); sfx.play("equip"); bountyBoard(); } }]
            }))
        }
    ]);
    setText(`Notices flap on a board outside the inn. You may hold ${QUESTS.maxActive} bounties at a time. Completed so far: ${q.done}.`);
    setActions([{ label: "Back to Town Square", onClick: town, kind: "neutral" }]);
}

function collectBounty(index) {
    const result = claimBounty(index);
    if (!result) return;
    fx.gold(result.bounty.gold);
    sfx.play("coin");
    if (result.levels > 0) {
        fx.levelUp();
        setTimeout(() => sfx.play("levelup"), 150);
    }
    render();
    bountyBoard();
    setText(`The clerk counts out ${result.bounty.gold} gold and you gain ${result.bounty.xp} XP.${result.levels > 0 ? ` You reach level ${player.level}!` : ""}`);
    announceAchievements(checkAchievements());
}

// ---- Hero: perks and achievements ----

function heroScreen(back = town) {
    if (typeof back !== "function") back = town;
    const points = perkPoints();
    const unlocked = ACHIEVEMENTS.filter(a => player.achievements[a.id]).length;
    showListPanel([
        {
            title: `Perks · ${points} point${points === 1 ? "" : "s"} to spend`,
            rows: PERK_ORDER.map(id => ({
                title: PERKS[id].name,
                tags: perkCount(id) ? [{ text: `×${perkCount(id)}`, kind: "equipped" }] : [],
                desc: PERKS[id].desc,
                buttons: [{ label: "Take", disabled: points <= 0, onClick: () => { if (takePerk(id)) { sfx.play("equip"); render(); heroScreen(back); } } }]
            }))
        },
        {
            title: `Achievements · ${unlocked} of ${ACHIEVEMENTS.length}`,
            rows: ACHIEVEMENTS.map(a => ({
                title: a.name,
                tags: player.achievements[a.id] ? [{ text: "Unlocked", kind: "equipped" }] : [],
                desc: a.desc,
                locked: !player.achievements[a.id],
                equipped: Boolean(player.achievements[a.id])
            }))
        }
    ]);
    setText(`Level ${player.level}. Attack ${playerAttack()} · Defense ${playerDefense()} · Max health ${player.maxHealth} · Crit ${Math.round(playerCritChance() * 100)}%. Each level grants one perk point.`);
    setActions([{ label: "Back", onClick: back, kind: "neutral" }]);
}
