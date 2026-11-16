// DOM rendering. Nothing in here changes game state; it only reflects it.

const el = {
    hpBar: document.querySelector("#hpBar"),
    hpText: document.querySelector("#hpText"),
    playerStatuses: document.querySelector("#playerStatuses"),
    xpBar: document.querySelector("#xpBar"),
    xpText: document.querySelector("#xpText"),
    goldText: document.querySelector("#goldText"),
    statsText: document.querySelector("#statsText"),
    gearWeapon: document.querySelector("#gearWeapon"),
    gearArmor: document.querySelector("#gearArmor"),
    gearAccessory: document.querySelector("#gearAccessory"),
    monsterPanel: document.querySelector("#monsterPanel"),
    monsterName: document.querySelector("#monsterName"),
    monsterLevel: document.querySelector("#monsterLevel"),
    monsterHpBar: document.querySelector("#monsterHpBar"),
    monsterHpText: document.querySelector("#monsterHpText"),
    monsterTraits: document.querySelector("#monsterTraits"),
    monsterSprite: document.querySelector("#monsterSprite"),
    spriteWrap: document.querySelector("#spriteWrap"),
    addWrap: document.querySelector("#addWrap"),
    addSprite: document.querySelector("#addSprite"),
    addName: document.querySelector("#addName"),
    addHpBar: document.querySelector("#addHpBar"),
    addHpText: document.querySelector("#addHpText"),
    muteBtn: document.querySelector("#muteBtn"),
    text: document.querySelector("#text"),
    inventory: document.querySelector("#inventory"),
    log: document.querySelector("#log"),
    actions: document.querySelector("#actions")
};

function pct(value, max) {
    if (!max) return 0;
    return Math.max(0, Math.min(100, (value / max) * 100));
}

function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function durabilityHtml(piece) {
    if (!piece || piece.durability === null || piece.durability === Infinity) return "";
    const low = piece.durability <= 5;
    return ` <span class="durability${low ? " low" : ""}">(${piece.durability} uses)</span>`;
}

function gearLabel(slot) {
    const item = equipped(slot);
    if (!item) return `<span class="durability">none</span>`;
    return escapeHtml(item.name) + durabilityHtml(item);
}

function renderHud() {
    el.hpBar.style.width = pct(player.health, player.maxHealth) + "%";
    el.hpText.textContent = `${player.health} / ${player.maxHealth}`;
    el.playerStatuses.innerHTML = battle
        ? Object.entries(battle.statuses).filter(([, turns]) => turns > 0)
            .map(([name, turns]) => `<span class="inv-tag ${name}">${STATUS_LABELS[name] || name}${name === "stun" || name === "defend" ? "" : ` ${turns}`}</span>`).join("")
        : "";
    const needed = xpToNext(player.level);
    el.xpBar.style.width = pct(player.xp, needed) + "%";
    el.xpText.textContent = (player.level >= MAX_LEVEL ? `Level ${player.level} (max)` : `Level ${player.level} · ${player.xp} / ${needed} XP`)
        + (player.ngPlus ? ` · NG+${player.ngPlus}` : "");
    el.goldText.textContent = `${player.gold} gold`;
    el.statsText.textContent = `${playerAttack()} / ${playerDefense()}`;
    el.gearWeapon.innerHTML = gearLabel("weapon");
    el.gearArmor.innerHTML = gearLabel("armor");
    el.gearAccessory.innerHTML = gearLabel("accessory");
}

function renderMonster() {
    if (!battle) {
        el.monsterPanel.classList.add("hidden");
        return;
    }
    el.monsterPanel.classList.remove("hidden");
    el.monsterPanel.classList.toggle("charging", Boolean(battle.boss && battle.boss.charging));
    el.monsterName.textContent = battle.monster.name;
    el.monsterLevel.textContent = `Level ${battle.monster.level}`;
    el.monsterHpBar.style.width = pct(battle.monsterHealth, battle.monster.health) + "%";
    el.monsterHpText.textContent = `${Math.max(0, battle.monsterHealth)} / ${battle.monster.health}`;

    const spriteSrc = monsterImage(battle.monster.id);
    if (el.monsterSprite.getAttribute("src") !== spriteSrc) el.monsterSprite.src = spriteSrc;
    el.monsterSprite.alt = battle.monster.name;
    el.spriteWrap.classList.toggle("targeted", Boolean(battle.add) && battle.target === "boss");

    if (battle.add) {
        el.addWrap.classList.remove("hidden");
        el.addWrap.classList.toggle("targeted", battle.target === "add");
        const addSrc = monsterImage(battle.add.spriteId || "drake_whelp");
        if (el.addSprite.getAttribute("src") !== addSrc) el.addSprite.src = addSrc;
        el.addName.textContent = battle.add.name;
        el.addHpBar.style.width = pct(battle.add.health, battle.add.maxHealth) + "%";
        el.addHpText.textContent = `${Math.max(0, battle.add.health)} / ${battle.add.maxHealth}`;
    } else if (!el.addWrap.classList.contains("dead")) {
        el.addWrap.classList.add("hidden");
    }
    const tags = [];
    if (battle.boss) tags.push(`<span class="inv-tag boss">Phase ${battle.boss.phase}${battle.boss.phase === 2 ? " · Airborne" : battle.boss.phase === 3 ? " · Enraged" : ""}</span>`);
    if (battle.boss && battle.boss.charging) tags.push(`<span class="inv-tag boss">Charging Inferno</span>`);
    if (battle.add) tags.push(`<span class="inv-tag">Targeting: ${battle.target === "add" ? battle.add.name : battle.monster.name}</span>`);
    if (battle.monster.boss) tags.push(`<span class="inv-tag boss">${battle.monster.final ? "Final Boss" : "Boss"}</span>`);
    if ((battle.monster.defense || 0) >= 8) tags.push(`<span class="inv-tag">Armored</span>`);
    Object.keys(battle.monster.traits || {}).forEach(t => tags.push(`<span class="inv-tag">${TRAIT_LABELS[t] || t}</span>`));
    el.monsterTraits.innerHTML = tags.join("");
}

function monsterImage(id) {
    return `img/monsters/${id}.jpg`;
}

function render() {
    renderHud();
    renderMonster();
}

// ---- Sound toggle ----

function renderMuteButton() {
    if (!el.muteBtn) return;
    const muted = sfx.isMuted();
    el.muteBtn.textContent = muted ? "Sound off" : "Sound on";
    el.muteBtn.classList.toggle("muted", muted);
}

if (el.muteBtn) {
    el.muteBtn.onclick = () => {
        sfx.setMuted(!sfx.isMuted());
        renderMuteButton();
        sfx.play("click");
    };
    renderMuteButton();
}

function setText(message) {
    el.text.textContent = message;
}

function clearLog() {
    el.log.innerHTML = "";
}

function log(message, kind = "") {
    const line = document.createElement("div");
    line.className = "log-line" + (kind ? " " + kind : "");
    line.textContent = message;
    el.log.appendChild(line);
    el.log.scrollTop = el.log.scrollHeight;
}

/**
 * actions: [{ label, hint?, onClick, kind?: "danger"|"neutral", disabled? }]
 */
function setActions(actions) {
    el.actions.innerHTML = "";
    actions.forEach((action, index) => {
        const btn = document.createElement("button");
        btn.className = "action-btn" + (action.kind ? " " + action.kind : "");
        btn.disabled = Boolean(action.disabled);
        const key = index < 9 ? `<kbd class="key">${index + 1}</kbd>` : "";
        btn.innerHTML = `<span class="action-label">${key}<span>${escapeHtml(action.label)}</span></span>` +
            (action.hint ? `<span class="action-hint">${escapeHtml(action.hint)}</span>` : "");
        btn.onclick = event => { sfx.play("click"); action.onClick(event); };
        el.actions.appendChild(btn);
    });
}

// Keys 1-9 trigger the matching action button; M toggles sound.
document.addEventListener("keydown", event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "m" || event.key === "M") {
        if (el.muteBtn) el.muteBtn.click();
        return;
    }
    const index = parseInt(event.key, 10) - 1;
    if (Number.isNaN(index) || index < 0 || index > 8) return;
    const btn = el.actions.querySelectorAll("button")[index];
    if (btn && !btn.disabled) {
        btn.classList.add("pressed");
        setTimeout(() => btn.classList.remove("pressed"), 120);
        btn.click();
    }
});

function setActionsEnabled(enabled) {
    el.actions.querySelectorAll("button").forEach(b => { b.disabled = !enabled; });
}

// ---- Inventory / shop list panel ----

function hideInventory() {
    el.inventory.classList.add("hidden");
    el.inventory.innerHTML = "";
}

/**
 * sections: [{ title, rows: [{ title, tags: [{text, kind}], desc, buttons: [{label, kind, disabled, onClick}], equipped, locked }], empty }]
 */
function showListPanel(sections) {
    el.inventory.innerHTML = "";
    el.inventory.classList.remove("hidden");
    sections.forEach(section => {
        const wrap = document.createElement("div");
        wrap.className = "inv-section";
        wrap.innerHTML = `<h3>${escapeHtml(section.title)}</h3>`;
        const list = document.createElement("div");
        list.className = "inv-list";
        if (!section.rows.length) {
            list.innerHTML = `<div class="inv-empty">${escapeHtml(section.empty || "Nothing here.")}</div>`;
        }
        section.rows.forEach(row => {
            const div = document.createElement("div");
            div.className = "inv-row" + (row.equipped ? " equipped" : "") + (row.locked ? " locked" : "");
            const tags = (row.tags || []).map(t => `<span class="inv-tag ${t.kind || ""}">${escapeHtml(t.text)}</span>`).join("");
            div.innerHTML = `<div><div class="inv-name">${escapeHtml(row.title)}${tags}</div>` +
                (row.desc ? `<div class="inv-desc">${escapeHtml(row.desc)}</div>` : "") + `</div>`;
            const actions = document.createElement("div");
            actions.className = "inv-actions";
            (row.buttons || []).forEach(b => {
                const btn = document.createElement("button");
                btn.className = "mini-btn" + (b.kind ? " " + b.kind : "");
                btn.textContent = b.label;
                btn.disabled = Boolean(b.disabled);
                btn.onclick = b.onClick;
                actions.appendChild(btn);
            });
            div.appendChild(actions);
            list.appendChild(div);
        });
        wrap.appendChild(list);
        el.inventory.appendChild(wrap);
    });
}

/** Replaces the list panel with free-form HTML (title screen, run summaries). */
function showPanelHtml(html) {
    el.inventory.innerHTML = html;
    el.inventory.classList.remove("hidden");
}

function summaryHtml(items) {
    return `<div class="summary">${items.map(([label, value]) =>
        `<div class="summary-item"><span class="stat-label">${escapeHtml(label)}</span><span class="stat-value">${escapeHtml(value)}</span></div>`).join("")}</div>`;
}

function itemStatText(def) {
    const parts = [];
    if (def.power) parts.push(`Power ${def.power}`);
    if (def.defense) parts.push(`Defense ${def.defense}`);
    if (def.durability && def.durability !== Infinity) parts.push(`${def.durability} uses`);
    if (def.heal) parts.push(`Heals ${def.heal}`);
    return parts.join(" · ");
}
