// Animated sprites. SPRITES says which sheets make up each character; `sprites` loads and
// combines them; `battlers` plays them on the battle stage. js/world.js reuses both.
//
// Sheets are never read back pixel by pixel, so everything also works from file://.

const PEOPLE = "img/sprites/people/";
const BEASTS = "img/sprites/monsters/";
const LPC_ROWS = { up: 0, left: 1, down: 2, right: 3 };

/** Frame numbers from a to b, inclusive. */
const span = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

/** One animation: `layers` are drawn in order, `cols` x `lines` cells of fw x fh. */
function anim(layers, fw, fh, cols, lines, rows, frames, rate = 8) {
    return { sheet: { layers: [].concat(layers).map(l => typeof l === "string" ? { src: l } : l), fw, fh, cols, lines }, rows, frames, rate };
}

/**
 * A person built from clothing layers. parts: names in img/sprites/people/<action>/, bottom first,
 * each a string or [name, tint]. weapon: { action: "slash"|"thrust", part, tint, big }.
 * A big weapon's sheet has 192px cells, so the body is centred inside them.
 */
function person(parts, weapon = null, attackAction = null) {
    const layers = (action, cell) => parts.map(p => {
        const [name, tint] = [].concat(p);
        return { src: `${PEOPLE}${action}/${name}.png`, tint, cell };
    });
    const action = attackAction || (weapon ? weapon.action : "slash");
    const cols = { slash: 6, thrust: 8, cast: 7 }[action];
    const attack = layers(action, 64);
    if (weapon) attack.push({ src: `${PEOPLE}${weapon.action}/${weapon.part}.png`, tint: weapon.tint });
    const size = weapon && weapon.big ? 192 : 64;
    return {
        idle: anim(layers("walk"), 64, 64, 9, 4, LPC_ROWS, [0], 1),
        walk: anim(layers("walk"), 64, 64, 9, 4, LPC_ROWS, span(1, 8), 10),
        attack: { ...anim(attack, size, size, cols, 4, LPC_ROWS, span(0, cols - 1), 14), centered: size > 64 },
        cast: anim(layers("cast"), 64, 64, 7, 4, LPC_ROWS, span(0, 6), 12),
        die: anim(layers("hurt"), 64, 64, 6, 1, { down: 0 }, span(0, 5), 9)
    };
}

const OUTFITS = {
    cloth: ["shoes", "pants", "shirt", "belt", "hair"],
    leather: ["shoes", "pants", "shirt", "leather", "shoulders", "bracers", "belt", "hair"],
    chain: ["shoes", "pants", "shirt", "chain", "belt", "chain_hood"],
    plate: ["plate_feet", "plate_legs", "plate", "plate_arms", "plate_hands", "plate_helmet"],
    dragonscale: ["plate_feet", "plate_legs", "plate", "plate_arms", "plate_hands", "plate_helmet"].map(p => [p, "#ff8a70"]),
    aegis: ["plate_feet", "plate_legs", "plate", "plate_arms", "plate_hands", "plate_helmet"].map(p => [p, "#ffe08a"])
};

const sword = tint => ({ action: "slash", part: "longsword", big: true, tint });
const HERO_WEAPONS = {
    stick: { action: "thrust", part: "staff" },
    sword: sword(),
    dagger: { action: "slash", part: "dagger" },
    knuckles: null,
    spear: { action: "thrust", part: "spear" },
    runeblade: sword("#b79cff"),
    frostbrand: sword("#8fdcff"),
    dragonbane: sword("#ff9a80"),
    starfall: sword("#ffe27a")
};

const golem = tint => {
    const layer = name => ({ src: `${BEASTS}golem-${name}.png`, tint });
    return {
        idle: anim(layer("walk"), 64, 64, 7, 4, LPC_ROWS, [0], 1),
        walk: anim(layer("walk"), 64, 64, 7, 4, LPC_ROWS, span(0, 6), 8),
        attack: anim(layer("atk"), 64, 96, 7, 4, LPC_ROWS, span(0, 6), 12),
        die: anim(layer("die"), 64, 64, 7, 2, { down: 0 }, span(0, 6), 9)
    };
};

const ghost = tint => ({
    idle: anim({ src: BEASTS + "ghost.png", tint }, 64, 64, 6, 4, LPC_ROWS, [0, 1, 2, 1], 5),
    attack: anim({ src: BEASTS + "ghost.png", tint }, 64, 64, 6, 4, LPC_ROWS, [3, 4, 5, 4], 9),
    die: anim({ src: BEASTS + "ghost-die.png", tint }, 40, 46, 3, 6, { down: 4 }, [0, 1, 2, 3, 4, 5], 8)
});

const bat = tint => ({
    idle: anim({ src: BEASTS + "bat.png", tint }, 64, 64, 7, 4, LPC_ROWS, span(1, 4), 10),
    attack: anim({ src: BEASTS + "bat.png", tint }, 64, 64, 7, 4, LPC_ROWS, [6, 5, 5, 6], 10)
});

// Ready-made people on one sheet: four rows of walking, four of attacking, one of falling.
const packed = (file, idle, walk, rate) => ({
    idle: anim(BEASTS + file, 64, 64, 9, 9, LPC_ROWS, idle, rate),
    walk: anim(BEASTS + file, 64, 64, 9, 9, LPC_ROWS, walk, rate),
    attack: anim(BEASTS + file, 64, 64, 9, 9, { up: 4, left: 5, down: 6, right: 7 }, span(0, 5), 11),
    die: anim(BEASTS + file, 64, 64, 9, 9, { down: 8 }, span(0, 5), 8)
});

const boarman = tint => {
    const layer = name => ({ src: `${BEASTS}boarman-${name}.png`, tint });
    return {
        idle: anim(layer("walk"), 64, 64, 9, 4, LPC_ROWS, [0], 1),
        walk: anim(layer("walk"), 64, 64, 9, 4, LPC_ROWS, span(1, 8), 8),
        attack: anim(layer("slash"), 64, 64, 6, 4, LPC_ROWS, span(0, 5), 11),
        die: anim(layer("hurt"), 64, 64, 6, 1, { down: 0 }, span(0, 5), 9)
    };
};

// The flying dragons list their rows clockwise from up, unlike the LPC sheets.
const flyer = file => {
    const rows = { up: 0, right: 1, down: 2, left: 3 };
    return {
        idle: anim(BEASTS + file, 144, 128, 3, 4, rows, [0, 1, 2, 1], 7),
        attack: anim(BEASTS + file, 144, 128, 3, 4, rows, [2, 1, 0, 0, 1], 12)
    };
};

const drake = (() => {
    const layers = ["wing-back", "tail-back", "", "tail-front", "wing-front"].map(p => `${BEASTS}drake${p ? "-" + p : ""}.png`);
    const rows = first => ({ up: first, left: first + 1, down: first + 2, right: first + 3 });
    const part = (first, frames, rate) => anim(layers, 64, 64, 13, 21, rows(first), frames, rate);
    return {
        idle: part(8, [0], 1),
        walk: part(8, span(1, 8), 10),
        attack: part(12, span(0, 5), 11),
        die: { ...part(0, span(0, 5), 9), rows: { down: 20 } }
    };
})();

const ROBE = tint => ["shoes", ["robe_skirt", tint], ["robe", tint], "rope", ["robe_hood", tint]];

// scale: size relative to the hero (mapScale: a different size on the maps). Keys are the monster ids in data.js, plus townsfolk.
const SPRITES = {
    slime: {
        scale: 1.1, anims: {
            idle: anim(BEASTS + "slime.png", 64, 64, 8, 4, LPC_ROWS, [0, 1, 2, 1], 5),
            attack: anim(BEASTS + "slime.png", 64, 64, 8, 4, { up: 0, left: 1, down: 0, right: 3 }, span(2, 7), 11),
            die: anim(BEASTS + "slime-die.png", 32, 32, 3, 6, { down: 4 }, span(0, 5), 8)
        }
    },
    bat: { scale: 1.2, lift: 22, anims: bat() },
    beast: {
        scale: 1.15, anims: {
            idle: anim(BEASTS + "boar-walk.png", 64, 64, 4, 4, LPC_ROWS, [0], 1),
            walk: anim(BEASTS + "boar-walk.png", 64, 64, 4, 4, LPC_ROWS, span(0, 3), 7),
            attack: anim(BEASTS + "boar-attack.png", 64, 64, 6, 4, LPC_ROWS, span(0, 5), 11),
            die: anim(BEASTS + "boar-die.png", 64, 64, 4, 4, LPC_ROWS, span(0, 3), 6)
        }
    },
    cave_troll: { scale: 1.55, anims: boarman("color:#6f8f5c") },
    spider: {
        scale: 1.25, anims: {
            idle: anim(BEASTS + "spider.png", 64, 64, 10, 5, LPC_ROWS, [0], 1),
            walk: anim(BEASTS + "spider.png", 64, 64, 10, 5, LPC_ROWS, span(4, 9), 10),
            attack: anim(BEASTS + "spider.png", 64, 64, 10, 5, LPC_ROWS, [0, 1, 2, 3], 9),
            die: anim(BEASTS + "spider.png", 64, 64, 10, 5, { down: 4 }, span(0, 3), 7)
        }
    },
    bandit: { anims: person(["body", "shoes", ["pants", "#8a8a8a"], ["leather", "#9a9a9a"], ["shoulders", "#9a9a9a"], "belt", ["chain_hood", "#6d6d78"]], { action: "slash", part: "dagger" }) },
    dire_wolf: {
        scale: 1.5, anims: (() => {
            const wolf = (rows, frames, rate) => anim(BEASTS + "wolf.png", 64, 32, 10, 12, rows, frames, rate);
            return {
                idle: wolf({ left: 11, right: 5 }, [5], 1),
                walk: wolf({ left: 11, right: 5 }, span(5, 9), 10),
                attack: wolf({ left: 10, right: 3 }, span(5, 9), 13),
                die: wolf({ down: 6 }, span(5, 8), 7)
            };
        })()
    },
    forest_witch: { scale: 1.15, anims: person(["body", ...ROBE("color:#9a7fd0")], null, "cast") },
    goblin: {
        scale: 1.1, anims: (() => {
            const rows = { down: 0, right: 1, up: 2, left: 3 };
            const gob = (r, frames, rate) => anim(BEASTS + "goblin.png", 64, 64, 11, 5, r, frames, rate);
            return { idle: gob(rows, [0], 1), walk: gob(rows, span(0, 7), 10), attack: gob(rows, [8, 9, 10, 9], 10), die: gob({ down: 4 }, span(0, 4), 8) };
        })()
    },
    skeleton: { anims: person(["skeleton", "chain", "chain_helmet"], sword()) },
    golem: { scale: 1.45, anims: golem("#c9a887") },
    mine_overseer: { scale: 1.3, anims: person(["body", "plate_feet", ["pants", "#8a7a6a"], "chain_jacket", "bracers", "belt", "leather_hat"], { action: "thrust", part: "staff", tint: "#8a8a90" }) },
    ice_wraith: { scale: 1.2, lift: 6, anims: ghost("color:#7fc8ff") },
    frost_giant: { scale: 1.9, anims: packed("frost-giant.png", [0], span(1, 8), 8) },
    harpy: { scale: 1.3, lift: 16, anims: packed("harpy.png", span(0, 7), span(0, 7), 10) },
    wyvern: { scale: 1, anims: flyer("wyvern.png") },
    drake: { scale: 1.4, anims: drake },
    cultist: { anims: person(["body", ...ROBE("color:#c0504d")], null, "cast") },
    dragon: {
        scale: 0.85, mapScale: 1.3, anims: {
            idle: anim(BEASTS + "dragon.png", 205, 161, 4, 4, { left: 0 }, span(0, 7), 9),
            attack: anim(BEASTS + "dragon.png", 205, 161, 4, 4, { left: 2 }, span(1, 7), 11)
        }
    },
    drake_whelp: { scale: 0.6, lift: 10, anims: flyer("whelp.png") },

    // Townsfolk
    smith: { anims: person(["body", "shoes", ["pants", "#8a7a6a"], "leather", "bracers", "belt"]) },
    trader: { anims: person(["body", ...ROBE("color:#7d6bd6")]) },
    apothecary: { anims: person(["body", "shoes", ["robe_skirt", "color:#5fae78"], ["robe", "color:#5fae78"], "rope", ["hair", "color:#c8c8d8"]]) },
    innkeeper: { anims: (({ idle, walk }) => ({ idle, walk }))(person(["princess"])) },
    clerk: { anims: person(["body", "shoes", ["pants", "#8a7a6a"], ["shirt", "#8fb4e0"], "belt", ["hair", "#7a5a48"]]) },
    child: { scale: 0.75, anims: person(["body", "shoes", ["pants", "#c08a5a"], ["shirt", "#e8c070"], ["hair", "#c8603a"]]) },
    villager: { anims: person(["body", "shoes", ["pants", "#8a6a8a"], ["shirt", "#c9a0a0"], "rope", "leather_hat"]) },
    guard: { anims: person(["body", "plate_feet", "plate_legs", "chain", "belt", "chain_helmet"]) },
    peddler: { anims: person(["body", ...ROBE("color:#c9a35a")]) }
};

const sprites = (() => {
    const images = {};
    const sheets = {};
    const usable = typeof Image !== "undefined";

    /** Resolves to the image, or null when the file is missing. */
    function loadImage(src) {
        return images[src] ||= new Promise(resolve => {
            if (!usable) return resolve(null);
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = () => resolve(null);
            img.src = src;
        });
    }

    function newCanvas(width, height) {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        canvas.getContext("2d").imageSmoothingEnabled = false;
        return canvas;
    }

    /** tint: "#hex" darkens toward a colour; "color:#hex" replaces the hue and keeps the shading. */
    function tinted(img, tint) {
        if (!tint) return img;
        const [mode, color] = tint.includes(":") ? tint.split(":") : ["multiply", tint];
        const canvas = newCanvas(img.width, img.height);
        const g = canvas.getContext("2d");
        g.drawImage(img, 0, 0);
        g.globalCompositeOperation = mode;
        g.fillStyle = color;
        g.fillRect(0, 0, canvas.width, canvas.height);
        g.globalCompositeOperation = "destination-in";
        g.drawImage(img, 0, 0);
        return canvas;
    }

    const sheetKey = sheet => JSON.stringify(sheet);

    /** Resolves to a canvas with every layer of the sheet combined, or null if none could load. */
    function getSheet(sheet) {
        return sheets[sheetKey(sheet)] ||= Promise.all(sheet.layers.map(l => loadImage(l.src))).then(loaded => {
            if (!loaded.some(Boolean)) return null;
            const canvas = newCanvas(sheet.fw * sheet.cols, sheet.fh * sheet.lines);
            const g = canvas.getContext("2d");
            loaded.forEach((img, i) => {
                if (!img) return;
                const { tint, cell } = sheet.layers[i];
                const source = tinted(img, tint);
                if (!cell || cell === sheet.fw) return g.drawImage(source, 0, 0);
                // Smaller cells sit in the middle of the big ones.
                const pad = (sheet.fw - cell) / 2;
                for (let y = 0; y < sheet.lines; y++) {
                    for (let x = 0; x < sheet.cols; x++) {
                        g.drawImage(source, x * cell, y * cell, cell, cell, x * sheet.fw + pad, y * sheet.fh + pad, cell, cell);
                    }
                }
            });
            return canvas;
        });
    }

    /** The hero's sprite follows whatever is equipped. */
    function hero() {
        const weapon = equipped("weapon"), armor = equipped("armor");
        const parts = OUTFITS[armor ? armor.id : "cloth"] || OUTFITS.cloth;
        return { anims: person(["body", ...parts], weapon ? HERO_WEAPONS[weapon.id] || null : null) };
    }

    const get = id => id === "hero" ? hero() : SPRITES[id] || null;

    /** Position of frame n in a direction: frames past the last column continue on the next row. */
    function cellOf(animation, dir, n) {
        const rows = animation.rows;
        const row = rows[dir] ?? rows.down ?? rows.left ?? 0;
        const index = row * animation.sheet.cols + animation.frames[n];
        return { index, x: index % animation.sheet.cols, y: Math.floor(index / animation.sheet.cols) };
    }

    return { usable, loadImage, getSheet, sheetKey, get, cellOf, newCanvas };
})();

/** Plays sprites on the battle stage. Slots: "player", "boss", "add" (the same names fx uses). */
const battlers = (() => {
    const slots = {};
    const canvases = { player: "#heroSprite", boss: "#monsterSprite", add: "#addSprite" };
    const calm = Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    let running = false;

    /** Puts a sprite in a slot. Does nothing when it is already there. */
    function show(slot, id) {
        if (!sprites.usable) return;
        const def = sprites.get(id);
        const key = id + (def ? JSON.stringify(def.anims.attack || "") : "");
        if (slots[slot] && slots[slot].key === key) return;
        const same = slots[slot] && slots[slot].id === id;
        slots[slot] = { id, key, def, canvas: document.querySelector(canvases[slot]), dir: slot === "player" ? "right" : "left" };
        // Load everything first so an attack never flickers in late.
        if (def) Object.values(def.anims).forEach(a => sprites.getSheet(a.sheet));
        if (!same) slots[slot].canvas.width = slots[slot].canvas.width;   // clears the previous fighter
        play(slot, "idle");
    }

    function play(slot, name) {
        const actor = slots[slot];
        if (!actor) return;
        const animation = actor.def && (actor.def.anims[name] || (name === "cast" ? actor.def.anims.attack : null));
        if (!animation) {
            if (!actor.def) drawGlyph(actor);
            return;   // no such animation: the CSS effects on the wrapper still play
        }
        sprites.getSheet(animation.sheet).then(sheet => {
            if (slots[slot] !== actor) return;
            if (!sheet) return drawGlyph(actor);
            Object.assign(actor, { name, animation, sheet, started: performance.now(), drawn: null });
            draw(actor, performance.now());
            if (!running) { running = true; requestAnimationFrame(tick); }
        });
    }

    function tick(now) {
        if (!battle) { running = false; return; }
        Object.keys(slots).forEach(slot => {
            const actor = slots[slot];
            if (!actor.sheet) return;
            const done = (now - actor.started) / 1000 * actor.animation.rate >= actor.animation.frames.length;
            if (done && actor.name !== "idle" && actor.name !== "die") return play(slot, "idle");
            draw(actor, now);
        });
        requestAnimationFrame(tick);
    }

    function draw(actor, now) {
        const { animation, sheet, canvas, def, dir } = actor;
        const { fw, fh } = animation.sheet;
        const count = animation.frames.length;
        let n = Math.max(0, Math.floor((now - actor.started) / 1000 * animation.rate));
        if (actor.name === "idle") n = calm ? 0 : n % count;
        else n = Math.min(count - 1, n);
        if (actor.drawn === n) return;
        actor.drawn = n;
        if (canvas.width !== fw || canvas.height !== fh) { canvas.width = fw; canvas.height = fh; }
        const scale = def.scale || 1;
        canvas.style.width = `calc(var(--px) * ${fw * scale}px)`;
        canvas.style.height = `calc(var(--px) * ${fh * scale}px)`;
        // Oversized cells have the body in the middle; pull them down so the feet stay put.
        const sink = animation.centered ? (fh - 64) / 2 : 0;
        canvas.style.marginBottom = `calc(var(--px) * ${((def.lift || 0) - sink) * scale}px)`;
        const g = canvas.getContext("2d");
        g.clearRect(0, 0, fw, fh);
        const cell = sprites.cellOf(animation, dir, n);
        g.drawImage(sheet, cell.x * fw, cell.y * fh, fw, fh, 0, 0, fw, fh);
    }

    /** Stand-in when a monster has no sheet: its emoji. */
    function drawGlyph(actor) {
        const { canvas } = actor;
        canvas.width = canvas.height = 64;
        canvas.style.width = canvas.style.height = "calc(var(--px) * 64px)";
        canvas.style.marginBottom = "0";
        const g = canvas.getContext("2d");
        g.font = "44px sans-serif";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(MONSTER_GLYPHS[actor.id] || "❔", 32, 36);
    }

    // What the ground and back wall of each zone's arena are made of. `wall` lists rows of tiles
    // from the top; each row repeats across the stage.
    const ROCK = [[370, 371, 372, 371]];
    const ARENAS = {
        cave: { wall: { sheet: "cavern", cols: 24, rows: [[13], [37], [61]] }, floor: { sheet: "terrain", cols: 32, rows: ROCK } },
        forest: { wall: { sheet: "forest", cols: 16, rows: [[98, 99], [114, 115], [112, 113]] }, under: 118, floor: { sheet: "terrain", cols: 32, rows: [[118, 181, 118, 182], [118, 118, 183, 118]] } },
        mines: { wall: { sheet: "cavern", cols: 24, rows: [[15, 16, 17], [39, 40, 41], [63, 64, 65]] }, floor: { sheet: "terrain", cols: 32, rows: ROCK } },
        peaks: { wall: { sheet: "snow", cols: 16, rows: [[33], [49], [65]] }, under: 51, floor: { sheet: "snow", cols: 16, rows: [[51, 52, 53, 54], [53, 51, 54, 52]] } },
        lair: { wall: { sheet: "cavern", cols: 24, rows: [[13], [37], [61]] }, floor: { sheet: "terrain", cols: 32, rows: [[367, 368, 369], ...ROCK, ...ROCK, ...ROCK, ...ROCK] } }
    };
    let arenaShown = null;

    /** Paints the backdrop for a zone. */
    function arena(zoneId) {
        if (!sprites.usable || arenaShown === zoneId) return;
        arenaShown = zoneId;
        const spec = ARENAS[zoneId] || ARENAS.cave;
        const canvas = document.querySelector("#arenaBack");
        const file = part => sprites.loadImage(`img/tiles/${part.sheet}.png`);
        Promise.all([file(spec.wall), file(spec.floor)]).then(([wall, floor]) => {
            if (arenaShown !== zoneId || !wall || !floor) return;
            const cols = 24, rows = 8;
            canvas.width = cols * 32;
            canvas.height = rows * 32;
            const g = canvas.getContext("2d");
            const put = (img, sheetCols, id, x, y) => g.drawImage(img, id % sheetCols * 32, Math.floor(id / sheetCols) * 32, 32, 32, x * 32, y * 32, 32, 32);
            for (let y = 0; y < rows; y++) {
                for (let x = 0; x < cols; x++) {
                    const top = spec.wall.rows[y];
                    if (top) {
                        if (spec.under !== undefined) put(floor, spec.floor.cols, spec.under, x, y);
                        put(wall, spec.wall.cols, top[x % top.length], x, y);
                    } else {
                        const line = spec.floor.rows[(y - spec.wall.rows.length) % spec.floor.rows.length];
                        put(floor, spec.floor.cols, line[(x + y) % line.length], x, y);
                    }
                }
            }
        });
    }

    /** Loads fighters and their backdrop ahead of time, so nobody appears late in the first fight. */
    function preload(ids, zoneId) {
        if (!sprites.usable) return;
        ids.map(id => sprites.get(id)).filter(Boolean).forEach(def => Object.values(def.anims).forEach(a => sprites.getSheet(a.sheet)));
        const spec = ARENAS[zoneId];
        if (spec) [spec.wall, spec.floor].forEach(part => sprites.loadImage(`img/tiles/${part.sheet}.png`));
    }

    return { show, play, arena, preload };
})();
