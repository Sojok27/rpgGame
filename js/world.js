// The walkable world: town and zone maps drawn with Phaser. The maps come from js/maps/*.js.
//
// The world never decides game rules. When the hero reaches something it calls runWorldAction()
// or a screen in main.js, and every fight goes through startBattle(). Any screen that calls
// setActions() hides the map; world.enter() brings it back exactly as it was left.

const world = (() => {
    const HERO_SPEED = 150;
    const REACH = 46;               // how close the hero must be to use something
    const CONTACT = 26;             // touching distance that starts a fight
    const SIGHT = 120;              // a monster this close gives chase
    const LEASH = 230;              // and gives up this far from home
    const RESPAWN_MS = 60000;
    const BOSS_ROOM = 70;           // a boss waits for the hero to be this far off before it reappears
    const GRACE_MS = 2500;          // safe moment after arriving, fleeing or winning
    const CHASE_SPEED = { bat: 105, beast: 95, spider: 85, bandit: 95, dire_wolf: 120, goblin: 100, skeleton: 75, golem: 50, ice_wraith: 90, frost_giant: 60, harpy: 125, drake: 105, cultist: 80 };
    // A colour laid over a whole map, and optionally patches of drifting fog,
    // a lamp the hero carries, or flakes in the air (rise: -1 falls like snow, 1 rises like embers).
    const MOODS = {
        forest: { color: 0x0c1638, alpha: 0.5, fog: 16 },
        mines: { color: 0x080510, alpha: 0.48, lamp: true },
        peaks: { color: 0x2a4a80, alpha: 0.24, fog: 8, flakes: { count: 90, rgb: "255,255,255", rise: -1 } },
        lair: { color: 0x1c0606, alpha: 0.45, flakes: { count: 45, rgb: "255,150,60", rise: 1 } }
    };
    const calm = Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    const TILESETS = ["terrain", "build", "objects", "cavern", "forest", "mine", "snow"];
    const PROPS = {
        chest: { file: "build", frames: [719], used: 751 },
        campfire: { file: "forest", frames: [81, 82, 83], used: 80 },
        shrine: { file: "cavern", frames: [209], above: 185, circle: 233 }
    };
    const KEYS = {
        ArrowUp: "up", w: "up", W: "up", ArrowDown: "down", s: "down", S: "down",
        ArrowLeft: "left", a: "left", A: "left", ArrowRight: "right", d: "right", D: "right"
    };

    const box = document.querySelector("#world");
    let game = null, scene = null;
    let mapName = null;             // the map the hero is on (kept while another screen is open)
    let active = false;             // true while the hero can walk
    let engaged = null;             // { foe, kills }: the monster that started the current fight
    let arriveAt = null;            // spawn to use on the next enter()
    let held = {};                  // directions currently pressed
    let nearest = null;             // the thing in reach
    let failed = false;

    const available = () => !failed && typeof Phaser !== "undefined" && typeof TileMaps !== "undefined" && sprites.usable;

    /**
     * Shows a map, creating it if the hero is not already there. Returns false when the world
     * cannot run (tests, missing files), and the caller then falls back to its text menu.
     */
    function enter(name) {
        if (!available() || !TileMaps[name]) return false;
        const sameMap = mapName === name && scene;
        const spawn = arriveAt;
        arriveAt = null;
        mapName = name;
        if (!sameMap) nearest = null;
        hideInventory();
        box.classList.remove("hidden");
        document.body.classList.add("exploring");
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        active = true;
        held = {};
        if (!game) boot();
        else if (sameMap) comeBack(spawn);
        else {
            engaged = null;
            scene = null;
            resize();
            // While the game is still starting up there is no scene yet; it will pick up mapName itself.
            const running = game.scene.getScene("world");
            if (running) running.scene.restart({ name, spawn: spawn || "start" });
        }
        showActions();
        return true;
    }

    /** Called by setActions(): another screen is taking over. */
    function pause() {
        if (!active) return;
        active = false;
        held = {};
        box.classList.add("hidden");
        document.body.classList.remove("exploring");
        if (scene) { scene.hero.setVelocity(0, 0); scene.scene.pause(); }
    }

    /** Forgets where the hero was, for a new or reloaded game. */
    function reset() {
        engaged = null;
        arriveAt = null;
        mapName = null;
        nearest = null;
    }

    function size() {
        return { width: Math.max(1, box.clientWidth), height: Math.max(1, box.clientHeight) };
    }

    function resize() {
        if (!game || !box.clientWidth) return;
        const { width, height } = size();
        game.scale.resize(width, height);
        if (scene) scene.cameras.main.setZoom(zoom());
    }

    const zoom = () => box.clientWidth < 560 ? 1.5 : 2;

    function boot() {
        game = new Phaser.Game({
            // WebGL refuses images opened straight from disk, so use the 2D canvas there.
            type: location.protocol === "file:" ? Phaser.CANVAS : Phaser.AUTO,
            parent: box, ...size(), backgroundColor: "#000000", pixelArt: true, banner: false,
            audio: { noAudio: true }, input: { keyboard: false, gamepad: false },
            scale: { mode: Phaser.Scale.NONE },
            physics: { default: "arcade", arcade: { debug: false } },
            scene: WorldScene()
        });
        window.addEventListener("resize", resize);
    }

    /** Back on the same map after a menu or a fight. */
    function comeBack(spawn) {
        resize();
        scene.scene.resume();
        // A spawn means the hero had left by an exit, so this is a fresh visit and beaten bosses are back.
        if (spawn) { scene.placeHero(spawn); scene.returnBosses(true); }
        if (engaged) {
            const { foe, kills } = engaged;
            engaged = null;
            if (player.kills > kills) scene.removeFoe(foe); else scene.sendHome(foe);
            scene.graceUntil = scene.time.now + GRACE_MS;
        }
        scene.refreshHero();
        scene.refreshEvents();
    }

    // ---- Actions panel ----

    function showActions() {
        const list = exploreActions(mapName);
        if (nearest) list.unshift({ label: nearest.label, hint: "Press E", onClick: () => use(), kind: "danger" });
        drawActions(list);
    }

    function setNearest(thing) {
        if (nearest === thing) return;
        nearest = thing;
        if (active) showActions();
    }

    function use() {
        if (!active || !nearest || engaged) return;
        const thing = nearest;
        held = {};
        if (thing.type === "event") {
            zoneEvent(ZONES.find(z => z.map === mapName), thing.kind, () => markEventUsed(eventKey(thing)));
        } else {
            runWorldAction(thing.action);
        }
    }

    /** A boss has been beaten: it leaves the map until it respawns (see returnBosses). */
    function bossFell(id) {
        const boss = scene && scene.things.find(t => t.type === "boss" && t.monster === id);
        if (!boss) return;
        boss.spent = true;
        boss.backAt = Date.now() + BOSS_RESPAWN_MS;   // the scene's own clock stops while it is paused
        boss.sprite.disableBody(true, true);
        boss.sign.setVisible(false);
        if (nearest === boss) nearest = null;
    }

    const eventKey = thing => mapName + ":" + thing.name;

    /** A monster has caught the hero. */
    function engage(foe) {
        if (engaged || !active) return;
        engaged = { foe, kills: player.kills };
        const zone = ZONES.find(z => z.map === mapName);
        setActionsEnabled(false);
        scene.hero.setVelocity(0, 0);
        sfx.play("charge");
        scene.cameras.main.flash(300, 255, 255, 255);
        setTimeout(() => { if (engaged && engaged.foe === foe && active) startBattle(foe.monster, zone.id); }, 320);
    }

    // ---- Input ----

    document.addEventListener("keydown", event => {
        if (!active || event.ctrlKey || event.metaKey || event.altKey) return;
        if (document.querySelector("#overlay.show")) return;
        const dir = KEYS[event.key];
        if (dir) { held[dir] = true; event.preventDefault(); }
        else if ((event.key === "e" || event.key === "E" || event.key === " ") && !event.repeat) { event.preventDefault(); use(); }
    });
    document.addEventListener("keyup", event => { if (KEYS[event.key]) held[KEYS[event.key]] = false; });
    window.addEventListener("blur", () => { held = {}; });

    // ---- The scene ----

    function WorldScene() {
        return class extends Phaser.Scene {
            constructor() { super("world"); }

            init(data) {
                this.mapName = data.name || mapName;
                this.spawnName = data.spawn || "start";
                this.ready = false;
                this.run = (this.run || 0) + 1;
            }

            create() {
                const name = this.mapName, run = this.run;
                const things = TileMaps[name].layers.find(l => l.name === "things").objects.map(readThing);
                const ids = [...new Set(things.map(t => t.monster || t.sprite).filter(id => id && SPRITES[id]))];
                const loading = this.add.text(12, 12, "Loading…", { color: "#cccccc", fontSize: "14px" });
                Promise.all([
                    ...TILESETS.map(file => sprites.loadImage(`img/tiles/${file}.png`).then(img => {
                        if (!img) throw new Error("missing tiles: " + file);
                        if (!this.textures.exists(file)) this.textures.addSpriteSheet(file, img, { frameWidth: 32, frameHeight: 32 });
                    })),
                    ...ids.map(id => this.prepare(id)),
                    this.prepare("hero")
                ]).then(() => {
                    if (this.run !== run) return;   // the hero has already moved on to another map
                    loading.destroy();
                    this.build(name, things);
                    scene = this;
                    this.ready = true;
                    resize();
                    if (!active) this.scene.pause();
                }).catch(error => {
                    // Without its art the world is unusable: fall back to the text menus for good.
                    console.error(error);
                    failed = true;
                    pause();
                    town();
                });
            }

            /** Loads a sprite's standing and walking sheets and defines an animation per direction. */
            prepare(id) {
                const def = sprites.get(id);
                const prefix = id === "hero" ? "hero" + sprites.sheetKey(def.anims.walk.sheet) : id;
                const jobs = ["idle", "walk"].map(name => {
                    const animation = def.anims[name] || def.anims.idle;
                    return sprites.getSheet(animation.sheet).then(canvas => {
                        if (!canvas) return;
                        const { sheet } = animation, texture = sprites.sheetKey(sheet);
                        if (!this.textures.exists(texture)) this.textures.addSpriteSheet(texture, canvas, { frameWidth: sheet.fw, frameHeight: sheet.fh });
                        ["up", "down", "left", "right"].forEach(dir => {
                            const key = `${prefix}:${name}:${dir}`;
                            if (this.anims.exists(key)) return;
                            this.anims.create({
                                key, frameRate: animation.rate, repeat: -1,
                                frames: animation.frames.map((_, n) => ({ key: texture, frame: sprites.cellOf(animation, dir, n).index }))
                            });
                        });
                    });
                });
                return Promise.all(jobs).then(() => prefix);
            }

            build(name, things) {
                if (!this.cache.tilemap.exists(name)) this.cache.tilemap.add(name, { format: Phaser.Tilemaps.Formats.TILED_JSON, data: TileMaps[name] });
                const map = this.make.tilemap({ key: name });
                const tiles = TILESETS.map(file => map.addTilesetImage(file, file));
                map.layers.forEach(({ name: layerName }, i) => {
                    const layer = map.createLayer(layerName, tiles, 0, 0);
                    if (layerName === "collision") {
                        layer.setVisible(false).setCollisionByExclusion([-1]);
                        this.walls = layer;
                    } else {
                        layer.setDepth(layerName.startsWith("above") ? 100000 + i : i);
                    }
                });
                const width = map.widthInPixels, height = map.heightInPixels;
                this.physics.world.setBounds(0, 0, width, height);
                this.spawns = {};
                this.things = [];
                this.foes = [];
                this.folk = [];
                this.exits = [];

                this.hero = this.actor("hero", 0, 0);
                this.hero.setCollideWorldBounds(true);
                this.physics.add.collider(this.hero, this.walls);

                things.forEach(t => this.addThing(t));
                this.setMood(MOODS[name], width, height);
                this.refreshHero();
                this.placeHero(this.spawnName);

                const camera = this.cameras.main;
                camera.setBounds(0, 0, width, height).setZoom(zoom()).setRoundPixels(true);
                camera.startFollow(this.hero, true);
                camera.fadeIn(250);
                // Hold a finger or the mouse to walk that way; tap something in reach to use it.
                this.input.on("pointerdown", pointer => {
                    const at = pointer.positionToCamera(camera);
                    if (nearest && Phaser.Math.Distance.Between(at.x, at.y, nearest.x, nearest.y - 16) < 40) { this.pointerUsed = true; use(); }
                });
                this.input.on("pointerup", () => { this.pointerUsed = false; });
                this.refreshEvents();
            }

            /** A pool of warm light, drawn over the map's darkness. */
            glow(x, y, scale) {
                if (!this.textures.exists("glow")) this.textures.addCanvas("glow", haze(128, 128, "255,190,110", 0.3));
                return this.add.image(x, y, "glow").setScale(scale).setBlendMode(Phaser.BlendModes.ADD).setDepth(150002);
            }

            setMood(mood, width, height) {
                this.fog = [];
                this.flakes = [];
                this.lamp = mood && mood.lamp ? this.glow(0, 0, 2) : null;
                if (!mood) return;
                this.add.rectangle(0, 0, width, height, mood.color, mood.alpha).setOrigin(0).setDepth(150000);
                if (mood.flakes && !calm) {
                    const { count, rgb, rise } = mood.flakes, key = "flake" + rgb;
                    if (!this.textures.exists(key)) this.textures.addCanvas(key, haze(8, 8, rgb, 1));
                    for (let i = 0; i < count; i++) {
                        const flake = this.add.image(Math.random() * width, Math.random() * height, key).setScale(0.4 + Math.random() * 0.6).setDepth(150003);
                        flake.fall = -rise * (30 + Math.random() * 45);
                        this.flakes.push(flake);
                    }
                }
                if (!mood.fog) return;
                if (!this.textures.exists("fog")) this.textures.addCanvas("fog", haze(128, 64, "200,215,235", 0.3));
                for (let i = 0; i < mood.fog; i++) {
                    const patch = this.add.image(Math.random() * width, (i + 0.5) / mood.fog * height, "fog").setScale(3 + Math.random() * 2).setDepth(150001);
                    patch.drift = calm ? 0 : 6 + Math.random() * 10;
                    this.fog.push(patch);
                }
            }

            actor(id, x, y) {
                const def = sprites.get(id);
                const sheet = def.anims.idle.sheet;
                const sprite = this.physics.add.sprite(x, y, sprites.sheetKey(sheet), 0);
                const scale = id === "hero" ? 1 : (def.mapScale || def.scale || 1);
                sprite.setScale(scale).setOrigin(0.5, 1);
                // Only the feet collide.
                sprite.body.setSize(20 / scale, 14 / scale).setOffset(sheet.fw / 2 - 10 / scale, sheet.fh - 14 / scale);
                sprite.look = id;
                sprite.facing = "down";
                return sprite;
            }

            animate(sprite, moving) {
                const key = `${sprite.look}:${moving ? "walk" : "idle"}:${sprite.facing}`;
                if (this.anims.exists(key)) sprite.play(key, true);
                sprite.setDepth(10 + sprite.y);
            }

            addThing(t) {
                const label = (text, y) => {
                    const sign = this.add.text(t.x, y, text, { fontFamily: "Segoe UI, sans-serif", fontSize: "33px", color: "#ffffff", stroke: "#000000", strokeThickness: 9 })
                        .setOrigin(0.5, 1).setScale(1 / 3).setDepth(200000);   // drawn large, so it stays sharp when zoomed
                    // Keep signs at the edge of the map readable.
                    const half = sign.displayWidth / 2 + 4;
                    sign.x = Phaser.Math.Clamp(sign.x, half, this.physics.world.bounds.width - half);
                    return sign;
                };
                if (t.type === "spawn") { this.spawns[t.name] = t; return; }
                if (t.type === "light") { this.glow(t.x, t.y - 16, t.size || 1.6); return; }
                if (t.type === "exit") { this.exits.push(t); label(t.label, t.top - 4); return; }
                if (t.type === "monster") {
                    const foe = { monster: t.monster, homeX: t.x, homeY: t.y, sprite: this.actor(t.monster, t.x, t.y), dead: false, nextThought: 0 };
                    foe.sprite.setCollideWorldBounds(true);
                    this.physics.add.collider(foe.sprite, this.walls);
                    this.foes.push(foe);
                    return;
                }
                if (t.type === "boss") {
                    const sprite = this.actor(t.monster, t.x, t.y);
                    this.block(sprite);
                    this.animate(sprite, false);
                    const sign = label(MONSTERS[t.monster].name, t.y - sprite.displayHeight + 3);
                    this.things.push({ ...t, sprite, sign, label: `Challenge ${MONSTERS[t.monster].name}`, action: "boss:" + t.monster });
                    return;
                }
                if (t.type === "npc") {
                    const sprite = this.actor(t.sprite, t.x, t.y);
                    this.block(sprite);
                    this.animate(sprite, false);
                    const person = { ...t, label: "Talk to " + TOWNSFOLK[t.name].name, sprite, homeX: t.x, homeY: t.y, nextThought: 0 };
                    if (t.wander) this.physics.add.collider(sprite, this.walls);
                    this.folk.push(person);
                    this.things.push(person);
                    return;
                }
                if (t.type === "door") { label(t.label, t.y - (t.name === "board" ? 34 : 104)); this.things.push({ ...t, label: "Enter: " + t.label }); if (t.name === "board") this.things.at(-1).label = "Read the Bounty Board"; return; }
                if (t.type === "event") {
                    const event = { ...t };
                    if (SPRITES[t.sprite]) {
                        event.body = this.actor(t.sprite, t.x, t.y);
                        this.block(event.body);
                        this.animate(event.body, false);
                    } else if (PROPS[t.sprite]) {
                        const prop = PROPS[t.sprite];
                        if (prop.circle) this.add.image(t.x, t.y + 10, prop.file, prop.circle).setDepth(9);
                        event.body = this.physics.add.staticSprite(t.x, t.y - 16, prop.file, prop.frames[0]).setDepth(10 + t.y);
                        event.body.body.setSize(26, 18).setOffset(3, 14);
                        this.physics.add.collider(this.hero, event.body);
                        if (prop.above) this.add.image(t.x, t.y - 48, prop.file, prop.above).setDepth(10 + t.y);
                        const key = "prop:" + t.sprite;
                        if (prop.frames.length > 1 && !this.anims.exists(key)) {
                            this.anims.create({ key, frameRate: 6, repeat: -1, frames: prop.frames.map(frame => ({ key: prop.file, frame })) });
                        }
                    }
                    this.things.push(event);
                }
            }

            /** Makes a standing figure solid to the hero. */
            block(sprite) {
                sprite.body.setImmovable(true);
                this.physics.add.collider(this.hero, sprite);
            }

            placeHero(spawnName) {
                const spot = this.spawns[spawnName] || this.spawns.start;
                this.hero.body.reset(spot.x, spot.y);
                this.graceUntil = this.time.now + GRACE_MS;
            }

            /** Redraws the hero in whatever is equipped now. */
            refreshHero() {
                this.prepare("hero").then(look => {
                    if (!this.hero || !this.hero.active) return;
                    this.hero.look = look;
                    this.animate(this.hero, false);
                });
            }

            /** Opened chests and spent campfires look the part until they refill. */
            refreshEvents() {
                this.things.filter(t => t.type === "event").forEach(t => {
                    t.spent = !eventReady(eventKey(t));
                    if (!t.body) return;
                    const prop = PROPS[t.sprite];
                    if (!prop) { t.body.setVisible(!t.spent); t.body.body.enable = !t.spent; return; }
                    if (t.spent) { t.body.stop(); t.body.setFrame(prop.used ?? prop.frames[0]); }
                    else if (prop.frames.length > 1) t.body.play("prop:" + t.sprite, true);
                    else t.body.setFrame(prop.frames[0]);
                });
            }

            removeFoe(foe) {
                foe.dead = true;
                foe.sprite.disableBody(true, true);
                foe.backAt = this.time.now + RESPAWN_MS;
            }

            /** Beaten bosses come back when their minute is up, but never on top of the hero. */
            returnBosses(now = false) {
                this.things.filter(t => t.type === "boss" && t.spent).forEach(t => {
                    if (!now && (Date.now() < t.backAt || Phaser.Math.Distance.Between(this.hero.x, this.hero.y, t.x, t.y) < BOSS_ROOM)) return;
                    t.spent = false;
                    t.sprite.enableBody(true, t.x, t.y, true, true);
                    t.sign.setVisible(true);
                    this.animate(t.sprite, false);
                });
            }

            sendHome(foe) {
                foe.sprite.body.reset(foe.homeX, foe.homeY);
            }

            update(time, delta) {
                if (!this.ready || !active) return;
                this.fog.forEach(patch => {
                    patch.x += patch.drift * delta / 1000;
                    if (patch.x - patch.displayWidth / 2 > this.physics.world.bounds.width) patch.x = -patch.displayWidth / 2;
                });
                // The same few flakes keep drifting through whatever part of the map is in view.
                const view = this.cameras.main.worldView;
                this.flakes.forEach(flake => {
                    flake.x = view.x + Phaser.Math.Wrap(flake.x - Math.abs(flake.fall) * 0.5 * delta / 1000 - view.x, 0, view.width);
                    flake.y = view.y + Phaser.Math.Wrap(flake.y + flake.fall * delta / 1000 - view.y, 0, view.height);
                });
                const now = this.time.now;
                this.moveHero();
                if (engaged) return;
                const { x, y } = this.hero;
                this.foes.forEach(foe => this.moveFoe(foe, now, x, y));
                this.folk.forEach(person => { if (person.wander) this.stroll(person, person.sprite, now, person.wander, 35); });
                if (engaged) return;

                const exit = this.exits.find(t => x >= t.left && x <= t.right && y >= t.top && y <= t.bottom + 2);
                if (exit) {
                    arriveAt = exit.spawn;
                    // On another map, arrive at the spawn named after this one, or at its start. A locked
                    // zone opens the world map instead, so the hero may yet come back here.
                    const zone = exit.action.startsWith("zone:") && ZONES.find(z => z.id === exit.action.slice(5));
                    if (exit.action === "town" || (zone && zoneUnlocked(zone))) arriveAt = mapName;
                    return runWorldAction(exit.action);
                }

                this.returnBosses();
                let best = null, bestDistance = REACH;
                this.things.forEach(t => {
                    if (t.spent) return;
                    if (t.type === "npc") { t.x = t.sprite.x; t.y = t.sprite.y; }
                    const distance = Phaser.Math.Distance.Between(x, y, t.x, t.y);
                    if (distance < bestDistance + (t.type === "boss" ? 24 : 0)) { best = t; bestDistance = distance; }
                });
                setNearest(best);
            }

            moveHero() {
                let dx = (held.right ? 1 : 0) - (held.left ? 1 : 0);
                let dy = (held.down ? 1 : 0) - (held.up ? 1 : 0);
                const pointer = this.input.activePointer;
                if (!dx && !dy && pointer.isDown && !this.pointerUsed) {
                    const at = pointer.positionToCamera(this.cameras.main);
                    if (Phaser.Math.Distance.Between(at.x, at.y, this.hero.x, this.hero.y - 20) > 14) { dx = at.x - this.hero.x; dy = at.y - (this.hero.y - 20); }
                }
                if (engaged) dx = dy = 0;
                const length = Math.hypot(dx, dy);
                this.hero.setVelocity(length ? dx / length * HERO_SPEED : 0, length ? dy / length * HERO_SPEED : 0);
                if (length) this.hero.facing = facing(dx, dy);
                this.animate(this.hero, length > 0);
                if (this.lamp) this.lamp.setPosition(this.hero.x, this.hero.y - 24);
                this.hero.setAlpha(this.foes.length && this.time.now < this.graceUntil && Math.floor(this.time.now / 120) % 2 ? 0.5 : 1);
            }

            moveFoe(foe, now, heroX, heroY) {
                const { sprite } = foe;
                if (foe.dead) {
                    if (now > foe.backAt && Phaser.Math.Distance.Between(heroX, heroY, foe.homeX, foe.homeY) > 420) {
                        foe.dead = false;
                        sprite.enableBody(true, foe.homeX, foe.homeY, true, true);
                    }
                    return;
                }
                const distance = Phaser.Math.Distance.Between(heroX, heroY, sprite.x, sprite.y);
                const strayed = Phaser.Math.Distance.Between(sprite.x, sprite.y, foe.homeX, foe.homeY);
                const safe = now < this.graceUntil;
                if (!safe && distance < CONTACT) return engage(foe);
                if (!safe && distance < SIGHT && strayed < LEASH) {
                    this.steer(sprite, heroX - sprite.x, heroY - sprite.y, CHASE_SPEED[foe.monster] || 60);
                    foe.nextThought = 0;
                } else {
                    this.stroll(foe, sprite, now, 80, 30);
                }
            }

            /** Idle wandering around a home point. */
            stroll(mind, sprite, now, range, speed) {
                if (now < mind.nextThought) {
                    this.animate(sprite, sprite.body.velocity.lengthSq() > 1);
                    return;
                }
                mind.nextThought = now + 900 + Math.random() * 1800;
                const dx = mind.homeX - sprite.x, dy = mind.homeY - sprite.y;
                if (Math.hypot(dx, dy) > range) this.steer(sprite, dx, dy, speed);
                else if (Math.random() < 0.5) { sprite.setVelocity(0, 0); this.animate(sprite, false); }
                else { const angle = Math.random() * Math.PI * 2; this.steer(sprite, Math.cos(angle), Math.sin(angle), speed); }
            }

            steer(sprite, dx, dy, speed) {
                const length = Math.hypot(dx, dy) || 1;
                sprite.setVelocity(dx / length * speed, dy / length * speed);
                // Some animals are only drawn from the side.
                const sideOnly = !("up" in sprites.get(sprite.look).anims.idle.rows);
                sprite.facing = sideOnly ? (dx < 0 ? "left" : "right") : facing(dx, dy);
                this.animate(sprite, true);
            }
        };
    }

    const facing = (dx, dy) => Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? "left" : "right") : (dy < 0 ? "up" : "down");

    /** A soft oval that fades out toward its edge. */
    function haze(width, height, rgb, alpha) {
        const canvas = sprites.newCanvas(width, height), g = canvas.getContext("2d"), r = width / 2;
        g.scale(1, height / width);
        const fade = g.createRadialGradient(r, r, 0, r, r, r);
        fade.addColorStop(0, `rgba(${rgb},${alpha})`);
        fade.addColorStop(1, `rgba(${rgb},0)`);
        g.fillStyle = fade;
        g.fillRect(0, 0, width, width);
        return canvas;
    }

    /** A map object with its properties unpacked and its bottom centre as x, y. */
    function readThing(o) {
        const properties = Object.fromEntries((o.properties || []).map(p => [p.name, p.value]));
        return { ...properties, name: o.name, type: o.type, x: o.x + o.width / 2, y: o.y + o.height, left: o.x, right: o.x + o.width, top: o.y, bottom: o.y + o.height };
    }

    return {
        enter, pause, reset, bossFell,
        available,
        isActive: () => active,
        /** For tests and debugging. */
        debug: () => ({ scene, mapName, nearest, engaged, active })
    };
})();
