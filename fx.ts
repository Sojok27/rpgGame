// Visual effects: screen shake, flashes, floating numbers, sprite animations and
// full-screen overlays. All effects are additive and never change game state.

import { sfx } from "./audio";
import { onHealthChanged, player } from "./state";
import type { DamageCause } from "./types";

type SpriteTarget = "boss" | "add" | "player" | "gold";
type FloatKind = "dmg" | "crit" | "heal" | "miss" | "gold" | "fire" | "poison";

export const fx = (() => {
    const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const flashEl = document.querySelector<HTMLElement>("#flash");
    const overlayEl = document.querySelector<HTMLElement>("#overlay");
    const gameEl = document.querySelector<HTMLElement>("#game");

    function restartAnimation(element: Element | null, className: string, duration?: number): void {
        if (!element) return;
        element.classList.remove(className);
        void (element as HTMLElement).offsetWidth;   // forces a reflow so the animation can replay
        element.classList.add(className);
        if (duration) setTimeout(() => element.classList.remove(className), duration);
    }

    function shake(strength: "light" | "heavy" = "light"): void {
        if (reduceMotion) return;
        restartAnimation(gameEl, `shake-${strength}`, 450);
    }

    function flash(kind: "red" | "fire" | "poison" | "white" | "gold"): void {
        if (reduceMotion || !flashEl) return;
        flashEl.className = "";
        void flashEl.offsetWidth;
        flashEl.classList.add("flash-" + kind);
    }

    /** Floats a number or word over an anchor element. kind: dmg | crit | heal | miss | gold | fire | poison */
    function float(text: string, kind: FloatKind, anchor: Element | null | undefined): void {
        if (!anchor) return;
        const span = document.createElement("span");
        span.className = "float " + kind;
        span.textContent = text;
        span.style.left = (35 + Math.random() * 30) + "%";
        anchor.appendChild(span);
        span.addEventListener("animationend", () => span.remove());
        setTimeout(() => span.remove(), 1500);
    }

    const sprites: Record<SpriteTarget, () => HTMLElement | null> = {
        boss: () => document.querySelector("#spriteWrap"),
        add: () => document.querySelector("#addWrap"),
        player: () => document.querySelector<HTMLElement>("#hud .stat-card"),
        gold: () => document.querySelectorAll<HTMLElement>("#hud .stat-card")[2] ?? null
    };

    function gold(delta: number): void {
        if (!delta) return;
        float((delta > 0 ? "+" : "") + delta + " gold", delta > 0 ? "gold" : "dmg", sprites.gold());
    }

    function spriteHit(target: SpriteTarget = "boss", crit = false): void {
        const wrap = sprites[target]();
        if (!wrap) return;
        restartAnimation(wrap, "hit", 450);
        if (!reduceMotion) restartAnimation(wrap.querySelector(".slash"), crit ? "slash-crit" : "slash-go", 400);
    }

    function spriteMiss(target: SpriteTarget = "boss"): void {
        const wrap = sprites[target]();
        if (!wrap) return;
        restartAnimation(wrap, "dodge", 400);
    }

    function spriteAttack(target: SpriteTarget = "boss"): void {
        if (reduceMotion) return;
        const wrap = sprites[target]();
        if (wrap) restartAnimation(wrap, "lunge", 500);
    }

    function spriteHeal(target: SpriteTarget = "boss"): void {
        const wrap = sprites[target]();
        if (wrap) restartAnimation(wrap, "glow-heal", 700);
    }

    const DEATH_MS = 950;

    function spriteDeath(target: SpriteTarget = "boss"): void {
        const wrap = sprites[target]();
        if (!wrap) return;
        wrap.classList.remove("airborne", "enraged", "charging", "targeted");
        wrap.classList.add("dead");
        if (target === "add") {
            // The add's slot is hidden once its death animation has played out.
            setTimeout(() => { wrap.classList.remove("dead"); wrap.classList.add("hidden"); }, DEATH_MS);
        }
    }

    function spriteEnter(): void {
        const wrap = sprites.boss();
        if (!wrap) return;
        wrap.classList.remove("dead", "airborne", "enraged", "charging", "targeted");
        const add = sprites.add();
        if (add) add.classList.remove("dead", "hit", "targeted");
        restartAnimation(wrap, "enter", 700);
    }

    function spriteState(state: "airborne" | "enraged" | "charging", on: boolean): void {
        const wrap = sprites.boss();
        if (wrap) wrap.classList.toggle(state, Boolean(on));
    }

    function playerHurt(amount: number, cause: DamageCause): void {
        const card = sprites.player();
        float("-" + amount, cause === "fire" ? "fire" : cause === "poison" ? "poison" : "dmg", card);
        restartAnimation(card, "hurt", 500);
        flash(cause === "fire" ? "fire" : cause === "poison" ? "poison" : "red");
        shake(amount >= player.maxHealth * 0.25 ? "heavy" : "light");
    }

    function playerHealed(amount: number): void {
        const card = sprites.player();
        float("+" + amount, "heal", card);
        restartAnimation(card, "healed", 600);
    }

    function levelUp(): void {
        const hud = document.querySelector("#hud");
        restartAnimation(hud, "levelup", 1200);
        flash("gold");
    }

    /** Full-screen illustrated overlay; resolves after `hold` ms when it has faded back out. */
    function overlay(image: string, title: string, subtitle: string, kind: "death" | "victory", hold = 2600): Promise<void> {
        return new Promise<void>(resolve => {
            if (!overlayEl) return resolve();
            overlayEl.innerHTML = `<img src="${image}" alt=""><div class="overlay-text"><h2>${title}</h2><p>${subtitle}</p></div>`;
            overlayEl.className = "overlay show " + kind;
            setTimeout(() => {
                overlayEl.classList.add("fade");
                setTimeout(() => { overlayEl.className = "overlay"; overlayEl.innerHTML = ""; resolve(); }, 900);
            }, hold);
        });
    }

    return { shake, flash, float, gold, spriteHit, spriteMiss, spriteAttack, spriteHeal, spriteDeath, spriteEnter, spriteState, playerHurt, playerHealed, levelUp, overlay, sprites, DEATH_MS };
})();

// React whenever the player's health actually moves.
onHealthChanged((delta, cause) => {
    if (delta < 0) {
        fx.playerHurt(-delta, cause);
        sfx.play(cause === "fire" ? "fire" : cause === "poison" ? "poison" : "hurt");
    } else if (delta > 0 && cause !== "silent") {
        fx.playerHealed(delta);
        sfx.play("heal");
    }
});
