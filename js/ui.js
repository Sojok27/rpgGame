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
    stage: document.querySelector("#stage"),
    stageLevel: document.querySelector("#stageLevel"),
    stageHpBar: document.querySelector("#stageHpBar"),
    stageHpGhost: document.querySelector("#stageHpGhost"),
    stageHpText: document.querySelector("#stageHpText"),
    stageStatuses: document.querySelector("#stageStatuses"),
    focusPips: document.querySelector("#focusPips"),
    intent: document.querySelector("#intent"),
    hpGhost: document.querySelector("#hpGhost"),
    monsterHpGhost: document.querySelector("#monsterHpGhost"),
    musicBtn: document.querySelector("#musicBtn"),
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
    const hpWidth = pct(player.health, player.maxHealth) + "%";
    el.hpBar.style.width = hpWidth;
    el.hpGhost.style.width = hpWidth;
    el.hpText.textContent = `${player.health} / ${player.maxHealth}`;
    const statusHtml = battle
        ? Object.entries(battle.statuses).filter(([, turns]) => turns > 0)
            .map(([name, turns]) => `<span class="inv-tag ${name}">${STATUS_LABELS[name] || name}${name === "stun" || name === "defend" ? "" : ` ${turns}`}</span>`).join("")
        : "";
    el.playerStatuses.innerHTML = statusHtml;
    el.stageStatuses.innerHTML = statusHtml;
    el.stageHpBar.style.width = hpWidth;
    el.stageHpGhost.style.width = hpWidth;
    el.stageHpText.textContent = `${player.health} / ${player.maxHealth}`;
    el.stageLevel.textContent = `Level ${player.level}`;
    el.focusPips.innerHTML = battle
        ? `<span class="focus-label">Focus</span>` + Array.from({ length: FOCUS.max }, (_, i) => `<span class="pip${i < battle.focus ? " on" : ""}"></span>`).join("")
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
    // Small screens hide the HUD during a fight; the stage already shows the hero.
    document.body.classList.toggle("in-battle", Boolean(battle));
    if (!battle) {
        el.stage.classList.add("hidden");
        return;
    }
    el.stage.classList.remove("hidden");
    el.stage.dataset.zone = battle.zoneId || "cave";
    const intent = intentInfo();
    el.intent.className = "intent" + (intent && intent.kind ? " " + intent.kind : "") + (intent ? "" : " hidden");
    el.intent.textContent = intent ? "Next: " + intent.text : "";
    el.monsterPanel.classList.toggle("charging", Boolean(battle.boss && battle.boss.charging));
    el.monsterName.textContent = battle.monster.name;
    el.monsterLevel.textContent = `Level ${battle.monster.level}`;
    el.monsterHpBar.style.width = pct(battle.monsterHealth, battle.monster.health) + "%";
    el.monsterHpGhost.style.width = el.monsterHpBar.style.width;
    el.monsterHpText.textContent = `${Math.max(0, battle.monsterHealth)} / ${battle.monster.health}`;

    setSprite(el.monsterSprite, battle.monster.id, MONSTERS[battle.monster.id].name);
    el.monsterSprite.alt = battle.monster.name;
    el.spriteWrap.classList.toggle("targeted", Boolean(battle.add) && battle.target === "boss");

    if (battle.add) {
        el.addWrap.classList.remove("hidden");
        el.addWrap.classList.toggle("targeted", battle.target === "add");
        setSprite(el.addSprite, battle.add.spriteId || "drake_whelp", battle.add.name);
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
    if (battle.elite) tags.push(`<span class="inv-tag boss">Elite</span>`);
    if (battle.monster.boss) tags.push(`<span class="inv-tag boss">${battle.monster.final ? "Final Boss" : "Boss"}</span>`);
    if ((battle.monster.defense || 0) >= 8) tags.push(`<span class="inv-tag">Armored</span>`);
    Object.keys(battle.monster.traits || {}).forEach(t => tags.push(`<span class="inv-tag">${TRAIT_LABELS[t] || t}</span>`));
    el.monsterTraits.innerHTML = tags.join("");
}

function monsterImage(id) {
    return `img/monsters/${id}.jpg`;
}

/** Generated portrait used when a monster has no image file: its initial on a colour derived from its name. */
function placeholderImage(name, id) {
    let hash = 0;
    for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) % 360;
    const glyph = MONSTER_GLYPHS[id];
    const initial = glyph || escapeHtml((name.replace(/^the\s+/i, "").trim()[0] || "?").toUpperCase());
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 150 150">` +
        `<defs><radialGradient id="g" cx="50%" cy="38%" r="75%"><stop offset="0" stop-color="hsl(${hash},55%,38%)"/><stop offset="1" stop-color="hsl(${hash},60%,8%)"/></radialGradient></defs>` +
        `<rect width="150" height="150" fill="url(#g)"/>` +
        `<text x="75" y="80" text-anchor="middle" dominant-baseline="middle" font-family="'Segoe UI Emoji','Apple Color Emoji','Noto Color Emoji',Georgia,serif" font-size="${glyph ? 76 : 84}" font-weight="700" fill="hsl(${hash},70%,82%)" fill-opacity="0.9">${initial}</text></svg>`;
    return "data:image/svg+xml," + encodeURIComponent(svg);
}

/** Points a sprite at a monster's portrait, falling back to a generated one if the file is missing. */
function setSprite(img, id, name) {
    img.alt = name;
    if (img.dataset.monster === id) return;
    img.dataset.monster = id;
    img.onerror = () => { img.onerror = null; img.src = placeholderImage(name, id); };
    img.src = monsterImage(id);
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

function renderMusicButton() {
    if (!el.musicBtn) return;
    const on = sfx.isMusicOn();
    el.musicBtn.textContent = on ? "Music on" : "Music off";
    el.musicBtn.classList.toggle("muted", !on);
}

if (el.musicBtn) {
    el.musicBtn.onclick = () => {
        sfx.setMusic(!sfx.isMusicOn());
        renderMusicButton();
        sfx.play("click");
    };
    renderMusicButton();
}

function setText(message) {
    el.text.textContent = message;
    // Replay the fade so a new line of story reads as a change, not a silent swap.
    el.text.classList.remove("swap");
    void el.text.offsetWidth;
    el.text.classList.add("swap");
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
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    // Nothing underneath a full-screen overlay should react to keys.
    if (document.querySelector("#overlay.show")) return;
    if (event.key === "m" || event.key === "M") {
        if (el.muteBtn) el.muteBtn.click();
        return;
    }
    if (event.key === "n" || event.key === "N") {
        if (el.musicBtn) el.musicBtn.click();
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

// ---- Toasts ----

/** A short notice that slides in at the corner and leaves on its own. */
function toast(title, body = "") {
    const host = document.querySelector("#toasts");
    if (!host) return;
    const div = document.createElement("div");
    div.className = "toast";
    div.innerHTML = `<strong>${escapeHtml(title)}</strong>${body ? `<span>${escapeHtml(body)}</span>` : ""}`;
    host.appendChild(div);
    setTimeout(() => div.classList.add("leaving"), 3600);
    setTimeout(() => div.remove(), 4200);
}

function announceAchievements(list) {
    if (!list || !list.length) return;
    list.forEach(a => toast("Achievement: " + a.name, a.desc));
    setTimeout(() => sfx.play("levelup"), 500);
}
