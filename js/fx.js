// Visual effects: screen shake, flashes, floating numbers, sprite animations and
// full-screen overlays. All effects are additive and never change game state.

const fx = (() => {
    const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const flashEl = document.querySelector("#flash");
    const overlayEl = document.querySelector("#overlay");
    const gameEl = document.querySelector("#game");

    function restartAnimation(element, className, duration) {
        if (!element) return;
        element.classList.remove(className);
        void element.offsetWidth;   // forces a reflow so the animation can replay
        element.classList.add(className);
        if (duration) setTimeout(() => element.classList.remove(className), duration);
    }

    function shake(strength = "light") {
        if (reduceMotion) return;
        restartAnimation(gameEl, `shake-${strength}`, 450);
    }

    function flash(kind) {
        if (reduceMotion || !flashEl) return;
        flashEl.className = "";
        void flashEl.offsetWidth;
        flashEl.classList.add("flash-" + kind);
    }

    /** Floats a number or word over an anchor element. kind: dmg | crit | heal | miss | gold | fire | poison */
    function float(text, kind, anchor) {
        if (!anchor) return;
        const span = document.createElement("span");
        span.className = "float " + kind;
        span.textContent = text;
        span.style.left = (35 + Math.random() * 30) + "%";
        anchor.appendChild(span);
        span.addEventListener("animationend", () => span.remove());
        setTimeout(() => span.remove(), 1500);
    }

    const stagePart = {
        boss: () => document.querySelector("#spriteWrap"),
        add: () => document.querySelector("#addWrap"),
        // In a fight the hero stands on the stage; elsewhere effects land on the health card.
        player: () => (battle ? document.querySelector("#playerWrap") : null) || document.querySelector("#hud .stat-card"),
        gold: () => document.querySelectorAll("#hud .stat-card")[2]
    };

    function gold(delta) {
        if (!delta) return;
        float((delta > 0 ? "+" : "") + delta + " gold", delta > 0 ? "gold" : "dmg", stagePart.gold());
    }

    function spriteHit(target = "boss", crit = false) {
        const wrap = stagePart[target]();
        if (!wrap) return;
        restartAnimation(wrap, "hit", 450);
        if (!reduceMotion) restartAnimation(wrap.querySelector(".slash"), crit ? "slash-crit" : "slash-go", 400);
    }

    function spriteMiss(target = "boss") {
        const wrap = stagePart[target]();
        if (!wrap) return;
        restartAnimation(wrap, "dodge", 400);
    }

    function spriteAttack(target = "boss") {
        if (reduceMotion) return;
        const wrap = stagePart[target]();
        battlers.play(target, "attack");
        if (wrap) restartAnimation(wrap, "lunge", 500);
    }

    /** The hero steps into a swing. */
    function playerAttack() {
        if (reduceMotion) return;
        battlers.play("player", "attack");
        restartAnimation(document.querySelector("#playerWrap"), "strike", 450);
    }

    /** The hero draws on focus or a potion. */
    function playerCast() {
        if (!reduceMotion) battlers.play("player", "cast");
    }

    function spriteHeal(target = "boss") {
        const wrap = stagePart[target]();
        if (wrap) restartAnimation(wrap, "glow-heal", 700);
    }

    const DEATH_MS = 950;

    function spriteDeath(target = "boss") {
        const wrap = stagePart[target]();
        if (!wrap) return;
        wrap.classList.remove("airborne", "enraged", "charging", "targeted");
        wrap.classList.add("dead");
        battlers.play(target, "die");
        if (target === "add") {
            // The add's slot is hidden once its death animation has played out.
            setTimeout(() => { wrap.classList.remove("dead"); wrap.classList.add("hidden"); }, DEATH_MS);
        }
    }

    function spriteEnter() {
        const wrap = stagePart.boss();
        if (!wrap) return;
        wrap.classList.remove("dead", "airborne", "enraged", "charging", "targeted");
        const add = stagePart.add();
        if (add) add.classList.remove("dead", "hit", "targeted");
        restartAnimation(wrap, "enter", 700);
    }

    function spriteState(state, on) {
        const wrap = stagePart.boss();
        if (wrap) wrap.classList.toggle(state, Boolean(on));
    }

    function playerHurt(amount, cause) {
        const card = stagePart.player();
        float("-" + amount, cause === "fire" ? "fire" : cause === "poison" ? "poison" : "dmg", card);
        restartAnimation(card, "hurt", 500);
        flash(cause === "fire" ? "fire" : cause === "poison" ? "poison" : "red");
        shake(amount >= player.maxHealth * 0.25 ? "heavy" : "light");
    }

    function playerHealed(amount) {
        const card = stagePart.player();
        float("+" + amount, "heal", card);
        restartAnimation(card, "healed", 600);
    }

    function levelUp() {
        const hud = document.querySelector("#hud");
        restartAnimation(hud, "levelup", 1200);
        flash("gold");
    }

    /** Full-screen illustrated overlay; resolves after `hold` ms when it has faded back out. */
    function overlay(image, title, subtitle, kind, hold = 2600) {
        return new Promise(resolve => {
            if (!overlayEl) return resolve();
            overlayEl.innerHTML = `<img src="${image}" alt="" onerror="this.remove()"><div class="overlay-text"><h2>${title}</h2><p>${subtitle}</p></div>`;
            overlayEl.className = "overlay show " + kind;
            setTimeout(() => {
                overlayEl.classList.add("fade");
                setTimeout(() => { overlayEl.className = "overlay"; overlayEl.innerHTML = ""; resolve(); }, 900);
            }, hold);
        });
    }

    return { shake, flash, float, gold, playerAttack, playerCast, spriteHit, spriteMiss, spriteAttack, spriteHeal, spriteDeath, spriteEnter, spriteState, playerHurt, playerHealed, levelUp, overlay, sprites: stagePart, DEATH_MS };
})();

// Called by state.changeHealth whenever the player's health actually moves.
function onHealthChanged(delta, cause) {
    if (!player) return;
    if (delta < 0) {
        fx.playerHurt(-delta, cause);
        sfx.play(cause === "fire" ? "fire" : cause === "poison" ? "poison" : "hurt");
    } else if (delta > 0 && cause !== "silent") {
        fx.playerHealed(delta);
        sfx.play("heal");
    }
}
