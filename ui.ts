// DOM rendering. Nothing in here changes game state; it only reflects it.

import { MAX_LEVEL, STATUS_LABELS, TRAIT_LABELS, xpToNext } from "./data";
import { sfx } from "./audio";
import { battle, equipped, player, playerAttack, playerDefense } from "./state";
import type { Action, EquippedItem, ItemDef, ListSection, SlotType, StatusName } from "./types";

function q<T extends HTMLElement>(selector: string): T {
    const node = document.querySelector<T>(selector);
    if (!node) throw new Error(`Missing element ${selector}`);
    return node;
}

export const el = {
    hpBar: q("#hpBar"),
    hpText: q("#hpText"),
    playerStatuses: q("#playerStatuses"),
    xpBar: q("#xpBar"),
    xpText: q("#xpText"),
    goldText: q("#goldText"),
    statsText: q("#statsText"),
    gearWeapon: q("#gearWeapon"),
    gearArmor: q("#gearArmor"),
    gearAccessory: q("#gearAccessory"),
    monsterPanel: q("#monsterPanel"),
    monsterName: q("#monsterName"),
    monsterLevel: q("#monsterLevel"),
    monsterHpBar: q("#monsterHpBar"),
    monsterHpText: q("#monsterHpText"),
    monsterTraits: q("#monsterTraits"),
    monsterSprite: q<HTMLImageElement>("#monsterSprite"),
    spriteWrap: q("#spriteWrap"),
    addWrap: q("#addWrap"),
    addSprite: q<HTMLImageElement>("#addSprite"),
    addName: q("#addName"),
    addHpBar: q("#addHpBar"),
    addHpText: q("#addHpText"),
    muteBtn: q<HTMLButtonElement>("#muteBtn"),
    text: q("#text"),
    inventory: q("#inventory"),
    log: q("#log"),
    actions: q("#actions")
};

function pct(value: number, max: number): number {
    if (!max) return 0;
    return Math.max(0, Math.min(100, (value / max) * 100));
}

export function escapeHtml(str: unknown): string {
    const map: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
    return String(str).replace(/[&<>"']/g, c => map[c]);
}

function durabilityHtml(piece: EquippedItem | null): string {
    if (!piece || piece.durability === null || piece.durability === Infinity) return "";
    const low = piece.durability <= 5;
    return ` <span class="durability${low ? " low" : ""}">(${piece.durability} uses)</span>`;
}

function gearLabel(slot: SlotType): string {
    const item = equipped(slot);
    if (!item) return `<span class="durability">none</span>`;
    return escapeHtml(item.name) + durabilityHtml(item);
}

export function renderHud(): void {
    el.hpBar.style.width = pct(player.health, player.maxHealth) + "%";
    el.hpText.textContent = `${player.health} / ${player.maxHealth}`;
    el.playerStatuses.innerHTML = battle
        ? (Object.entries(battle.statuses) as [StatusName, number][]).filter(([, turns]) => turns > 0)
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

export function renderMonster(): void {
    if (!battle) {
        el.monsterPanel.classList.add("hidden");
        return;
    }
    const b = battle;
    el.monsterPanel.classList.remove("hidden");
    el.monsterPanel.classList.toggle("charging", Boolean(b.boss && b.boss.charging));
    el.monsterName.textContent = b.monster.name;
    el.monsterLevel.textContent = `Level ${b.monster.level}`;
    el.monsterHpBar.style.width = pct(b.monsterHealth, b.monster.health) + "%";
    el.monsterHpText.textContent = `${Math.max(0, b.monsterHealth)} / ${b.monster.health}`;

    const spriteSrc = monsterImage(b.monster.id);
    if (el.monsterSprite.getAttribute("src") !== spriteSrc) el.monsterSprite.src = spriteSrc;
    el.monsterSprite.alt = b.monster.name;
    el.spriteWrap.classList.toggle("targeted", Boolean(b.add) && b.target === "boss");

    if (b.add) {
        el.addWrap.classList.remove("hidden");
        el.addWrap.classList.toggle("targeted", b.target === "add");
        const addSrc = monsterImage(b.add.spriteId || "drake_whelp");
        if (el.addSprite.getAttribute("src") !== addSrc) el.addSprite.src = addSrc;
        el.addName.textContent = b.add.name;
        el.addHpBar.style.width = pct(b.add.health, b.add.maxHealth) + "%";
        el.addHpText.textContent = `${Math.max(0, b.add.health)} / ${b.add.maxHealth}`;
    } else if (!el.addWrap.classList.contains("dead")) {
        el.addWrap.classList.add("hidden");
    }
    const tags = [];
    if (b.boss) tags.push(`<span class="inv-tag boss">Phase ${b.boss.phase}${b.boss.phase === 2 ? " · Airborne" : b.boss.phase === 3 ? " · Enraged" : ""}</span>`);
    if (b.boss && b.boss.charging) tags.push(`<span class="inv-tag boss">Charging Inferno</span>`);
    if (b.add) tags.push(`<span class="inv-tag">Targeting: ${b.target === "add" ? b.add.name : b.monster.name}</span>`);
    if (b.monster.boss) tags.push(`<span class="inv-tag boss">${b.monster.final ? "Final Boss" : "Boss"}</span>`);
    if ((b.monster.defense || 0) >= 8) tags.push(`<span class="inv-tag">Armored</span>`);
    Object.keys(b.monster.traits || {}).forEach(t => tags.push(`<span class="inv-tag">${TRAIT_LABELS[t] || t}</span>`));
    el.monsterTraits.innerHTML = tags.join("");
}

export function monsterImage(id: string): string {
    return `/img/monsters/${id}.jpg`;
}

export function render(): void {
    renderHud();
    renderMonster();
}

// ---- Sound toggle ----

function renderMuteButton(): void {
    const muted = sfx.isMuted();
    el.muteBtn.textContent = muted ? "Sound off" : "Sound on";
    el.muteBtn.classList.toggle("muted", muted);
}

el.muteBtn.onclick = () => {
    sfx.setMuted(!sfx.isMuted());
    renderMuteButton();
    sfx.play("click");
};
renderMuteButton();

export function setText(message: string): void {
    el.text.textContent = message;
}

export function clearLog(): void {
    el.log.innerHTML = "";
}

export function log(message: string, kind = ""): void {
    const line = document.createElement("div");
    line.className = "log-line" + (kind ? " " + kind : "");
    line.textContent = message;
    el.log.appendChild(line);
    el.log.scrollTop = el.log.scrollHeight;
}

/**
 * actions: [{ label, hint?, onClick, kind?: "danger"|"neutral", disabled? }]
 */
export function setActions(actions: Action[]): void {
    el.actions.innerHTML = "";
    actions.forEach((action, index) => {
        const btn = document.createElement("button");
        btn.className = "action-btn" + (action.kind ? " " + action.kind : "");
        btn.disabled = Boolean(action.disabled);
        const key = index < 9 ? `<kbd class="key">${index + 1}</kbd>` : "";
        btn.innerHTML = `<span class="action-label">${key}<span>${escapeHtml(action.label)}</span></span>` +
            (action.hint ? `<span class="action-hint">${escapeHtml(action.hint)}</span>` : "");
        btn.onclick = () => { sfx.play("click"); action.onClick(); };
        el.actions.appendChild(btn);
    });
}

// Keys 1-9 trigger the matching action button; M toggles sound.
document.addEventListener("keydown", event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "m" || event.key === "M") {
        el.muteBtn.click();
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

export function setActionsEnabled(enabled: boolean): void {
    el.actions.querySelectorAll("button").forEach(b => { b.disabled = !enabled; });
}

// ---- Inventory / shop list panel ----

export function hideInventory(): void {
    el.inventory.classList.add("hidden");
    el.inventory.innerHTML = "";
}

/**
 * sections: [{ title, rows: [{ title, tags: [{text, kind}], desc, buttons: [{label, kind, disabled, onClick}], equipped, locked }], empty }]
 */
export function showListPanel(sections: ListSection[]): void {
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
export function showPanelHtml(html: string): void {
    el.inventory.innerHTML = html;
    el.inventory.classList.remove("hidden");
}

export function summaryHtml(items: [string, string][]): string {
    return `<div class="summary">${items.map(([label, value]) =>
        `<div class="summary-item"><span class="stat-label">${escapeHtml(label)}</span><span class="stat-value">${escapeHtml(value)}</span></div>`).join("")}</div>`;
}

export function itemStatText(def: Omit<Partial<ItemDef>, "durability"> & { durability?: number | null }): string {
    const parts = [];
    if (def.power) parts.push(`Power ${def.power}`);
    if (def.defense) parts.push(`Defense ${def.defense}`);
    if (def.durability && def.durability !== Infinity) parts.push(`${def.durability} uses`);
    if (def.heal) parts.push(`Heals ${def.heal}`);
    return parts.join(" · ");
}
