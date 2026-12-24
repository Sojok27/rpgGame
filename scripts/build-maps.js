// Generates the starting versions of js/maps/*.js.
//
//   node scripts/build-maps.js [town] [cave] [forest] [mines]
//
// The output is Tiled's "JavaScript map" format, so the maps can also be opened and edited in Tiled
// (https://www.mapeditor.org). Running this script again OVERWRITES such edits for the maps it builds.
//
// Layers: ground, path, detail, solid (drawn under the hero); above1-3 (drawn over the hero);
// collision (hidden: any tile there blocks movement); things (objects the game reacts to).

const fs = require("fs");
const path = require("path");

const TILESETS = [
    { name: "terrain", width: 1024, height: 1024 },
    { name: "build", width: 1024, height: 1024 },
    { name: "objects", width: 1024, height: 1024 },
    { name: "cavern", width: 768, height: 512 },
    { name: "forest", width: 512, height: 512 },
    { name: "mine", width: 512, height: 1024 }
];
let gid = 1;
TILESETS.forEach(t => { t.first = gid; t.columns = t.width / 32; t.count = t.columns * t.height / 32; gid += t.count; });
const first = name => TILESETS.find(t => t.name === name).first;
// Tile ids below are positions within one tileset image: row * columns + column.
const T = id => first("terrain") + id;
const B = id => first("build") + id;
const O = id => first("objects") + id;
const C = id => first("cavern") + id;
const F = id => first("forest") + id;
const M = id => first("mine") + id;
const BLOCK = C(111);

const LAYERS = ["ground", "path", "detail", "solid", "above1", "above2", "above3", "collision"];

// A fixed random sequence, so rebuilding a map gives the same map.
let seed = 7;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = list => list[Math.floor(random() * list.length)];

class GameMap {
    constructor(name, width, height) {
        Object.assign(this, { name, width, height, things: [] });
        this.layers = Object.fromEntries(LAYERS.map(l => [l, new Array(width * height).fill(0)]));
    }
    inside(x, y) { return x >= 0 && y >= 0 && x < this.width && y < this.height; }
    set(layer, x, y, tile) { if (this.inside(x, y)) this.layers[layer][y * this.width + x] = tile; }
    get(layer, x, y) { return this.inside(x, y) ? this.layers[layer][y * this.width + x] : 0; }
    block(x, y, w = 1, h = 1) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set("collision", x + i, y + j, BLOCK); }
    open(x, y, w = 1, h = 1) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set("collision", x + i, y + j, 0); }
    /** Stamps rows of tile ids; null leaves a cell alone. */
    stamp(layer, x, y, rows, tile = id => id) {
        rows.forEach((row, j) => row.forEach((id, i) => { if (id !== null) this.set(layer, x + i, y + j, tile(id)); }));
    }
    /** An object the game reacts to. x, y, w, h are in tiles; the point used is the bottom centre. */
    thing(type, name, x, y, properties = {}, w = 1, h = 1) {
        this.things.push({
            id: this.things.length + 1, name, type, visible: true, rotation: 0,
            x: x * 32, y: y * 32, width: w * 32, height: h * 32,
            properties: Object.entries(properties).map(([key, value]) => ({ name: key, type: typeof value === "number" ? "float" : "string", value }))
        });
    }
    save() {
        const layers = LAYERS.map((name, i) => ({
            id: i + 1, name, type: "tilelayer", x: 0, y: 0, width: this.width, height: this.height,
            opacity: name === "collision" ? 0.5 : 1, visible: name !== "collision", data: this.layers[name]
        }));
        layers.push({ id: LAYERS.length + 1, name: "things", type: "objectgroup", draworder: "topdown", x: 0, y: 0, opacity: 1, visible: true, objects: this.things });
        const data = {
            type: "map", version: "1.10", tiledversion: "1.10.2", orientation: "orthogonal", renderorder: "right-down", infinite: false,
            compressionlevel: -1, width: this.width, height: this.height, tilewidth: 32, tileheight: 32,
            nextlayerid: layers.length + 1, nextobjectid: this.things.length + 1, layers,
            tilesets: TILESETS.map(t => ({
                firstgid: t.first, name: t.name, image: `../../img/tiles/${t.name}.png`, imagewidth: t.width, imageheight: t.height,
                tilewidth: 32, tileheight: 32, columns: t.columns, tilecount: t.count, margin: 0, spacing: 0
            }))
        };
        const file = path.join(__dirname, "..", "js", "maps", this.name + ".js");
        fs.writeFileSync(file, `(function(name,data){\n if(typeof onTileMapLoaded === 'undefined') {\n  if(typeof TileMaps === 'undefined') TileMaps = {};\n  TileMaps[name] = data;\n } else {\n  onTileMapLoaded(name,data);\n }\n if(typeof module === 'object' && module && module.exports) {\n  module.exports = data;\n }})(${JSON.stringify(this.name)},\n${JSON.stringify(data)});\n`);
        console.log(`js/maps/${this.name}.js  ${this.width}x${this.height}`);
    }
}

/** Set of cells built from rectangles. */
class Area {
    constructor() { this.cells = new Set(); }
    rect(x, y, w, h) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.cells.add(`${x + i},${y + j}`); return this; }
    has(x, y) { return this.cells.has(`${x},${y}`); }
    each(fn) { this.cells.forEach(key => fn(...key.split(",").map(Number))); }
}

/**
 * Draws an area with the usual LPC edge set. `edge` is the top-left tile of the 3x3 patch and `hole`
 * the top-left of the 2x2 inner corners. The area must be at least two tiles thick everywhere.
 */
function blob(map, layer, area, { edge, hole, cols, tile, centers }) {
    area.each((x, y) => {
        const n = area.has(x, y - 1), s = area.has(x, y + 1), w = area.has(x - 1, y), e = area.has(x + 1, y);
        const col = !w ? 0 : !e ? 2 : 1, row = !n ? 0 : !s ? 2 : 1;
        let id = edge + row * cols + col;
        if (col === 1 && row === 1) {
            if (!area.has(x + 1, y + 1)) id = hole;
            else if (!area.has(x - 1, y + 1)) id = hole + 1;
            else if (!area.has(x + 1, y - 1)) id = hole + cols;
            else if (!area.has(x - 1, y - 1)) id = hole + cols + 1;
            else if (centers && random() < 0.25) id = pick(centers);
        }
        map.set(layer, x, y, tile(id));
    });
}

/** Finds the lowest "above" layer that keeps a new treetop in front of the ones already drawn. */
function canopy(map, cells) {
    let level = 1;
    cells.forEach(([x, y]) => { for (let l = 3; l >= level; l--) if (map.get("above" + l, x, y)) { level = Math.min(3, l + 1); break; } });
    cells.forEach(([x, y, tile]) => map.set("above" + level, x, y, tile));
}

/** A tree given as rows of ids. The bottom row stands on the ground; x, y is its top-left cell. */
function tree(map, x, y, rows, tile, trunk) {
    canopy(map, rows.slice(0, -1).flatMap((row, j) => row.map((id, i) => [x + i, y + j, tile(id)])));
    rows[rows.length - 1].forEach((id, i) => map.set("solid", x + i, y + rows.length - 1, tile(id)));
    trunk.forEach(i => map.block(x + i, y + rows.length - 1));
}
const pine = (map, x, y) => tree(map, x, y, [[30, 31], [62, 63], [94, 95], [126, 127], [158, 159]], T, [0, 1]);
const oak = (map, x, y) => tree(map, x, y, [[925, 926, 927], [957, 958, 959], [989, 990, 991], [1021, 1022, 1023]], T, [1]);
const sapling = (map, x, y) => tree(map, x, y, [[955, 956], [987, 988], [1019, 1020]], T, [0, 1]);

/** Dense forest on a grid of 2x2 blocks. `has(i, j)` says whether block i, j has trees. */
function forest(map, has) {
    for (let j = 0; j < map.height / 2; j++) {
        for (let i = 0; i < map.width / 2; i++) {
            if (!has(i, j)) continue;
            const x = i * 2, y = j * 2;
            const top = has(i, j - 1) ? [98, 99] : [96, 97];
            const bottom = has(i, j + 1) ? [114, 115] : [112, 113];
            map.stamp("solid", x, y, [top, bottom], F);
            map.block(x, y, 2, 2);
        }
    }
}

/** A house: slate roof over a wall three tiles high, with a door and windows. Returns the doorstep. */
function house(map, x, y, width, { wall, roof, roofRows = 3, door, sign }) {
    const strip = (left, middle, right) => [left, ...new Array(width - 2).fill(middle), right];
    const roofTiles = [];
    for (let j = 0; j < roofRows; j++) {
        const row = roof + (j === 0 ? 0 : j === roofRows - 1 ? 64 : 32);
        roofTiles.push(strip(row, row + 1, row + 2));
    }
    // The hero can walk behind the top of the roof.
    map.stamp("above1", x, y, roofTiles.slice(0, 1), B);
    map.stamp("solid", x, y + 1, roofTiles.slice(1), B);
    const base = y + roofRows;
    map.stamp("solid", x, base, [0, 32, 64].map(row => strip(wall + row, wall + row + 1, wall + row + 2)), B);
    map.block(x, y + 1, width, roofRows + 2);
    map.stamp("above2", x + door, base + 1, [[291], [323]], B);
    for (let i = 1; i < width - 1; i += 2) {
        if (Math.abs(i - door) >= 1 && i !== door) map.stamp("above2", x + i, base, [[296], [328]], B);
    }
    if (sign) map.set("above2", x + door, base, B(sign));
    return { x: x + door, y: base + 3 };
}

// ---- Town ----

function buildTown() {
    const W = 46, H = 34;
    const map = new GameMap("town", W, H);
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) map.set("ground", x, y, T(random() < 0.1 ? pick([181, 182, 183]) : 118));
    }

    // Forest all round, open to the road in the east.
    const edge = (i, j) => i < 2 || j >= H / 2 - 2 || (i >= W / 2 - 2 && (j < 8 || j > 9)) || (i === 2 && [3, 4, 11, 12, 13].includes(j)) || (i === W / 2 - 3 && [13, 14].includes(j)) || (j === H / 2 - 3 && i < 6);
    forest(map, (i, j) => i >= 0 && j >= 2 && i < W / 2 && j < H / 2 ? edge(i, j) : j >= H / 2 || i < 0 || i >= W / 2);

    // Cliffs in the north with the cave mouth.
    for (let x = 0; x < W; x++) [38, 70, 102, 134].forEach((id, j) => { map.set("solid", x, j, T(id)); map.block(x, j); });
    map.stamp("detail", 22, 2, [[161, 162], [193, 194], [225, 226]], T);
    map.layers.above1[3 * W + 22] = T(193);
    map.layers.above1[3 * W + 23] = T(194);

    const paths = new Area()
        .rect(17, 15, 12, 7)          // square
        .rect(22, 4, 2, 12)           // north, to the cave
        .rect(28, 17, 18, 2)          // east road
        .rect(12, 13, 11, 2)          // blacksmith
        .rect(23, 13, 10, 2)          // apothecary
        .rect(9, 21, 9, 2).rect(17, 20, 2, 3)   // inn
        .rect(28, 20, 2, 8).rect(29, 26, 6, 2); // trinkets
    blob(map, "path", paths, { edge: 79, hole: 16, cols: 32, tile: T, centers: [175, 176, 177] });

    house(map, 9, 7, 6, { wall: 64, roof: 419, door: 3, sign: 657 });
    house(map, 30, 7, 6, { wall: 297, roof: 428, door: 2, sign: 658 });
    house(map, 6, 15, 8, { wall: 288, roof: 419, door: 4, sign: 661 });
    house(map, 31, 20, 7, { wall: 288, roof: 428, door: 3 });

    // Pond
    const pond = new Area().rect(14, 25, 9, 4).rect(16, 24, 5, 6);
    blob(map, "ground", pond, { edge: 358, hole: 295, cols: 32, tile: T });
    pond.each((x, y) => map.block(x, y));
    [[17, 26, 966], [18, 26, 967], [20, 27, 968]].forEach(([x, y, id]) => map.set("detail", x, y, T(id)));

    // Square: fountain, notice board, market stall
    map.set("above1", 20, 17, T(401)); map.set("solid", 20, 18, T(433)); map.block(20, 18);
    map.set("solid", 26, 15, B(575)); map.set("above2", 26, 15, O(756)); map.block(26, 15);
    map.set("solid", 9, 13, B(447)); map.block(9, 13);
    map.stamp("solid", 16, 11, [[447, 479]], B); map.block(16, 11, 2);
    map.stamp("above1", 36, 13, [[691, 692]], B); map.stamp("solid", 36, 14, [[723, 724]], B); map.block(36, 14, 2);
    map.stamp("above1", 7, 24, [[693, 694, 695]], B); map.stamp("solid", 7, 25, [[725, 726, 727]], B); map.block(7, 25, 3);
    map.stamp("solid", 30, 15, [[648, 649, 650, 651]], O); map.block(30, 15, 4);
    map.stamp("above1", 13, 12, [[107]], B);

    // Fences along the east road
    [30, 33, 36, 39].forEach(x => { map.stamp("solid", x, 19, [[536, 537, 538]], B); map.block(x, 19, 3); });

    oak(map, 18, 6); oak(map, 25, 5); oak(map, 37, 8); oak(map, 24, 23); sapling(map, 5, 11); sapling(map, 27, 9);
    pine(map, 39, 21); pine(map, 40, 4); sapling(map, 11, 25);

    for (let i = 0; i < 70; i++) {
        const x = 4 + Math.floor(random() * 38), y = 5 + Math.floor(random() * 25);
        if (["path", "solid", "detail", "collision", "above1", "above2"].some(l => map.get(l, x, y))) continue;
        map.set("detail", x, y, random() < 0.7 ? T(pick([373, 374, 375])) : F(pick([49, 52, 53, 13, 28])));
    }

    map.thing("spawn", "start", 22, 19);
    map.thing("spawn", "cave", 22, 6);
    map.thing("spawn", "road", 41, 17);
    map.thing("spawn", "forest", 42, 18);
    map.thing("exit", "cave", 22, 3, { action: "zone:cave", spawn: "cave", label: "The Cave" }, 2, 1);
    map.thing("exit", "road", 45, 16, { action: "map", spawn: "road", label: "The road out" }, 1, 4);
    map.open(22, 3, 2, 1);

    const door = (name, label, x, y, action) => map.thing("door", name, x, y, { label, action });
    door("smithy", "Blacksmith", 12, 12, "shop:blacksmith");
    door("apothecary", "Apothecary", 32, 12, "shop:apothecary");
    door("inn", "The Inn", 10, 20, "inn");
    door("trinkets", "Trinket Trader", 34, 25, "shop:trinkets");
    door("board", "Bounty Board", 26, 15, "bounties");

    const npc = (name, sprite, x, y, wander = 0) => map.thing("npc", name, x, y, { sprite, action: "talk:" + name, wander });
    npc("smith", "smith", 14, 14); npc("trader", "trader", 32, 26); npc("clerk", "clerk", 25, 16);
    npc("innkeeper", "innkeeper", 12, 21); npc("guard", "guard", 24, 7); npc("child", "child", 20, 20, 60); npc("villager", "villager", 29, 24, 70);
    map.save();
}

// ---- Underground ----

/**
 * Cuts rooms out of solid rock. `face(x, col)` picks the top tile of the rock face shown above each
 * room; col is 0 at its left end, 2 at its right end and 1 between. Leave three rows for that face.
 */
function carve(map, floor, face) {
    const isFloor = (x, y) => floor.has(x, y);
    // The three rows above a floor's north edge show the rock face.
    const faceRow = (x, y) => {
        if (isFloor(x, y)) return -1;
        for (let k = 1; k <= 3; k++) if (isFloor(x, y + k)) return 3 - k;
        return -1;
    };
    const isFace = (x, y) => faceRow(x, y) >= 0;
    const isVoid = (x, y) => !isFloor(x, y) && !isFace(x, y);

    for (let y = 0; y < map.height; y++) {
        for (let x = 0; x < map.width; x++) {
            if (isFloor(x, y)) { map.set("ground", x, y, T(random() < 0.05 ? 370 : pick([371, 372]))); continue; }
            map.block(x, y);
            const row = faceRow(x, y);
            if (row >= 0) {
                map.set("ground", x, y, T(371));
                const col = !isFace(x - 1, y) ? 0 : !isFace(x + 1, y) ? 2 : 1;
                map.set("path", x, y, C(face(x, col) + row * 24));
                continue;
            }
            const n = !isVoid(x, y - 1), s = !isVoid(x, y + 1), w = !isVoid(x - 1, y), e = !isVoid(x + 1, y);
            let id = 111;
            if (n || s || w || e) id = 86 + (n ? 0 : s ? 48 : 24) + (w ? 0 : e ? 2 : 1);
            else if (!isVoid(x - 1, y - 1)) id = 89;
            else if (!isVoid(x + 1, y - 1)) id = 90;
            else if (!isVoid(x - 1, y + 1)) id = 113;
            else if (!isVoid(x + 1, y + 1)) id = 114;
            if (id !== 111) map.set("ground", x, y, T(371));
            map.set("path", x, y, C(id));
        }
    }
}

// ---- The Cave ----

function buildCave() {
    const W = 52, H = 38;
    const map = new GameMap("cave", W, H);
    const floor = new Area()
        .rect(4, 7, 12, 8).rect(6, 14, 7, 3)              // entrance
        .rect(16, 10, 5, 3)
        .rect(20, 8, 13, 10).rect(23, 17, 6, 2)           // slime hall
        .rect(23, 18, 3, 13)                              // way south
        .rect(5, 24, 14, 10).rect(8, 33, 7, 2)            // west grotto
        .rect(18, 28, 9, 3)
        .rect(25, 29, 5, 2)
        .rect(29, 25, 18, 10)                             // crystal lake
        .rect(39, 15, 3, 11)                              // stair to the troll
        .rect(34, 7, 14, 9);                              // the troll's den

    carve(map, floor, (x, col) => 12 + col);

    // Way out, and the dark crack that hides the gambler
    map.stamp("detail", 8, 5, [[129], [153]], C); map.open(8, 6);
    map.stamp("detail", 44, 23, [[128], [152]], C);

    // Underground lake
    const lake = new Area().rect(35, 28, 7, 5);
    blob(map, "detail", lake, { edge: 9, hole: 81, cols: 24, tile: C });
    lake.each((x, y) => map.block(x, y));

    const small = (x, y, id) => { map.set("solid", x, y, C(id)); map.block(x, y); };
    const tall = (x, y, top, bottom) => { map.set("above1", x, y - 1, C(top)); map.set("solid", x, y, C(bottom)); map.block(x, y); };
    small(5, 8, 226); small(14, 13, 228); small(31, 9, 228); small(21, 16, 226); small(6, 25, 249); small(17, 32, 228);
    small(33, 27, 273); small(43, 32, 249); small(31, 33, 273); small(45, 26, 249); small(35, 8, 226); small(46, 14, 228);
    tall(34, 33, 250, 274); tall(44, 28, 250, 274); tall(30, 16, 133, 157); tall(7, 32, 133, 157); tall(46, 9, 250, 274); tall(36, 14, 133, 157);
    [275, 276].forEach((id, i) => small(11 + i, 7, id));
    [[12, 15], [27, 9], [37, 11], [44, 12], [41, 9], [10, 27], [24, 24]].forEach(([x, y]) => map.set("detail", x, y, C(71)));
    [[45, 14], [40, 8]].forEach(([x, y]) => map.set("detail", x, y, C(95)));

    // The peddler's tent
    map.stamp("above1", 13, 24, [[526, 527, 528]], B);
    map.stamp("above1", 12, 25, [[557, 558, 559, 560]], B);
    map.stamp("solid", 12, 26, [[589, 590, 591, 592], [621, 622, 623, 624], [653, 654, 655, 656]], B);
    map.block(12, 26, 4, 3);

    map.thing("spawn", "start", 8, 8);
    map.thing("exit", "town", 8, 6, { action: "town", spawn: "start", label: "Back to town" });

    const event = (name, kind, x, y, label, sprite = "") => map.thing("event", name, x, y, { kind, label, sprite });
    event("chest1", "chest", 31, 12, "Open the chest", "chest");
    event("chest2", "chest", 6, 28, "Open the chest", "chest");
    event("chest3", "chest", 45, 33, "Open the chest", "chest");
    event("campfire", "campfire", 26, 13, "Sit by the campfire", "campfire");
    event("shrine", "shrine", 31, 27, "Approach the shrine", "shrine");
    event("merchant", "merchant", 16, 28, "Talk to the peddler", "peddler");
    event("hideout", "hideout", 44, 24, "Slip into the crack");

    const foe = (monster, x, y) => map.thing("monster", monster, x, y, { monster });
    [["slime", 12, 12], ["slime", 23, 10], ["slime", 29, 15], ["bat", 24, 15], ["slime", 24, 21], ["bat", 24, 29], ["beast", 9, 30], ["bat", 15, 31],
        ["slime", 8, 26], ["beast", 32, 30], ["bat", 38, 26], ["beast", 44, 30], ["bat", 40, 19]].forEach(([id, x, y]) => foe(id, x, y));
    map.thing("boss", "cave_troll", 41, 11, { monster: "cave_troll" });
    map.save();
}

// ---- The Haunted Forest ----

function buildForest() {
    const W = 56, H = 44;
    const map = new GameMap("forest", W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) map.set("ground", x, y, T(random() < 0.12 ? pick([181, 182, 183]) : 118));

    // Clearings and the ways between them, in blocks of 2x2 tiles.
    const open = new Area()
        .rect(0, 10, 5, 2)                                // from town
        .rect(4, 8, 6, 6)                                 // first glade
        .rect(6, 4, 2, 5).rect(3, 1, 8, 4)                // spider glen
        .rect(10, 2, 4, 2).rect(13, 1, 6, 4)              // wolf pond
        .rect(10, 10, 4, 2).rect(13, 8, 6, 6)             // crossroads
        .rect(15, 4, 2, 5)
        .rect(5, 13, 2, 4).rect(2, 16, 7, 4)              // graveyard
        .rect(9, 18, 3, 2).rect(11, 16, 9, 5)             // bandit camp
        .rect(15, 13, 2, 4)
        .rect(18, 10, 4, 2).rect(21, 7, 6, 7)             // the witch's hollow
        .rect(24, 13, 2, 5).rect(19, 17, 9, 2);           // the road onward
    forest(map, (i, j) => !open.has(i, j) && !(i < 0 && open.has(0, j)) && !(i >= W / 2 && open.has(W / 2 - 1, j)));

    const paths = new Area()
        .rect(-2, 20, 48, 2)
        .rect(13, 8, 2, 13).rect(31, 7, 2, 14)
        .rect(11, 21, 2, 13).rect(31, 21, 2, 14)
        .rect(48, 24, 2, 11).rect(31, 34, 27, 2);
    blob(map, "path", paths, { edge: 79, hole: 16, cols: 32, tile: T, centers: [175, 176, 177] });

    const small = (x, y, tile) => { map.set("solid", x, y, tile); map.block(x, y); };
    const tall = (x, y, top, bottom) => { map.set("above1", x, y - 1, top); map.set("solid", x, y, bottom); map.block(x, y); };
    const wide = (x, y, ids, tile) => { map.stamp("solid", x, y, [ids], tile); map.block(x, y, ids.length); };
    const dead = (x, y) => tree(map, x, y, [[16, 17, 18], [48, 49, 50], [80, 81, 82]], O, [1]);
    const web = (x, y) => map.stamp("above1", x, y, [[76, 77], [92, 93]], F);
    const cocoon = (x, y) => tall(x, y, F(78), F(94));

    // First glade
    dead(9, 16); wide(16, 25, [55, 56], F); small(17, 18, F(54)); small(9, 25, F(27));

    // Spider glen
    web(6, 2); web(19, 2); web(10, 7); web(17, 7); web(12, 2);
    cocoon(9, 4); cocoon(18, 5); cocoon(20, 8); dead(15, 1); wide(7, 7, [57, 58], F);

    // Wolf pond
    const pond = new Area().rect(33, 3, 4, 3);
    blob(map, "ground", pond, { edge: 358, hole: 295, cols: 32, tile: T });
    pond.each((x, y) => map.block(x, y));
    map.set("detail", 34, 4, T(966)); map.set("detail", 35, 4, T(967));
    [[28, 4], [30, 8], [36, 8]].forEach(([x, y]) => map.set("detail", x, y, C(71)));
    small(27, 8, F(27)); small(28, 2, F(54));

    // Crossroads
    dead(34, 15); dead(26, 24); wide(34, 25, [57, 58], F); small(27, 17, F(27));

    // Graveyard, fenced along the north
    wide(4, 32, [529, 530, 530, 530, 530, 531].map(id => id + 32), B); map.stamp("above1", 4, 31, [[529, 530, 530, 530, 530, 531]], B);
    wide(14, 32, [561, 562, 563], B); map.stamp("above1", 14, 31, [[529, 530, 531]], B);
    map.stamp("solid", 5, 34, [[820, 821], [852, 853], [884, 885]], O); map.block(5, 34, 2, 3);
    tall(8, 36, O(822), O(854)); small(10, 36, O(823)); tall(14, 35, O(983), O(1015)); small(16, 35, O(951));
    small(8, 39, O(919)); small(10, 39, O(951)); small(12, 39, O(823)); small(14, 39, O(919));
    dead(15, 36);

    // Bandit camp
    map.stamp("above1", 24, 32, [[526, 527, 528]], B);
    map.stamp("above1", 23, 33, [[557, 558, 559, 560]], B);
    map.stamp("solid", 23, 34, [[589, 590, 591, 592], [621, 622, 623, 624], [653, 654, 655, 656]], B);
    map.block(23, 34, 4, 3);
    tall(36, 40, B(285), B(317)); tall(37, 40, B(285), B(317)); small(23, 40, O(384)); small(24, 40, O(385));
    wide(36, 32, [55, 56], F);

    // The witch's hollow: her circle, her hut and what is left of her guests
    map.stamp("detail", 46, 17, [[294, 295, 296], [318, 319, 320]], C);
    map.stamp("above1", 50, 15, [[46, 47]], F); map.stamp("solid", 50, 16, [[62, 63]], F); map.block(50, 16, 2);
    dead(42, 14); dead(51, 22); cocoon(44, 25); cocoon(52, 20);
    [[45, 17], [49, 21], [44, 23]].forEach(([x, y]) => map.set("detail", x, y, C(71)));
    [[43, 18], [50, 19], [47, 15]].forEach(([x, y]) => map.set("detail", x, y, F(13)));

    for (let i = 0; i < 170; i++) {
        const x = Math.floor(random() * W), y = Math.floor(random() * H);
        if (["path", "solid", "detail", "collision", "above1", "above2"].some(l => map.get(l, x, y))) continue;
        map.set("detail", x, y, F(pick([13, 29, 45, 48, 49, 50, 51])));
    }

    map.thing("spawn", "start", 3, 21);
    map.thing("spawn", "east", 52, 35);
    map.thing("spawn", "mines", 52, 35);
    map.thing("exit", "town", 0, 20, { action: "town", spawn: "start", label: "Back to town" }, 1, 2);
    map.thing("exit", "road", 55, 34, { action: "zone:mines", spawn: "east", label: "To the mines" }, 1, 2);

    const event = (name, kind, x, y, label, sprite = "") => map.thing("event", name, x, y, { kind, label, sprite });
    event("chest1", "chest", 8, 5, "Open the chest", "chest");
    event("chest2", "chest", 4, 38, "Open the chest", "chest");
    event("chest3", "chest", 28, 35, "Open the chest", "chest");
    event("campfire", "campfire", 29, 38, "Sit by the campfire", "campfire");
    event("shrine", "shrine", 28, 6, "Approach the shrine", "shrine");
    event("merchant", "merchant", 16, 23, "Talk to the peddler", "peddler");
    event("hideout", "hideout", 51, 17, "Knock at the straw hut");

    const foe = (monster, x, y) => map.thing("monster", monster, x, y, { monster });
    [["spider", 11, 5], ["spider", 16, 5], ["spider", 13, 11], ["dire_wolf", 23, 5], ["dire_wolf", 30, 6], ["dire_wolf", 32, 12], ["spider", 24, 20],
        ["bandit", 30, 18], ["bandit", 34, 22], ["spider", 7, 37], ["dire_wolf", 12, 36], ["bandit", 31, 37], ["bandit", 35, 37], ["bandit", 27, 40],
        ["spider", 41, 20], ["dire_wolf", 49, 30]].forEach(([id, x, y]) => foe(id, x, y));
    map.thing("boss", "forest_witch", 47, 18, { monster: "forest_witch" });
    map.save();
}

// ---- The Abandoned Mines ----

function buildMines() {
    const W = 60, H = 46;
    const map = new GameMap("mines", W, H);
    const floor = new Area()
        .rect(4, 6, 14, 8).rect(17, 8, 12, 4)             // entrance
        .rect(28, 5, 18, 12)                              // the pithead
        .rect(8, 13, 3, 10).rect(4, 22, 14, 8)            // stores
        .rect(17, 25, 8, 3).rect(24, 22, 16, 9)           // the junction
        .rect(34, 16, 3, 7)
        .rect(27, 30, 3, 6).rect(5, 35, 27, 8)            // flooded gallery
        .rect(39, 25, 8, 3).rect(46, 21, 10, 10)          // the gold seam
        .rect(50, 30, 3, 7).rect(36, 36, 20, 8)           // the overseer's hall
        .rect(31, 39, 6, 2);
    carve(map, floor, (x, col) => col === 0 ? 15 : col === 2 ? 17 : [15, 16, 16, 17][x % 4]);

    const small = (x, y, tile) => { map.set("solid", x, y, tile); map.block(x, y); };
    const tall = (x, y, top, bottom) => { map.set("above1", x, y - 1, top); small(x, y, bottom); };
    /** Two tiles wide and two high; only the lower row is in the way. */
    const heap = (x, y, id) => { map.stamp("above1", x, y - 1, [[id, id + 1]], M); map.stamp("solid", x, y, [[id + 16, id + 17]], M); map.block(x, y, 2); };
    const lantern = (x, y) => { small(x, y, M(153)); map.thing("light", "lantern", x, y); };
    const coal = 256, copper = 258, silver = 260, iron = 262, bronze = 264, gold = 268, goldBox = 366;

    // Rails: along the entrance, down through the junction, and east to the gold
    const across = (x1, x2, y) => { for (let x = x1; x <= x2; x++) map.set("detail", x, y, C(x === x1 ? 115 : x === x2 ? 117 : 116)); };
    const down = (x, y1, y2) => { for (let y = y1; y <= y2; y++) map.set("detail", x, y, C(y === y1 ? 140 : y === y2 ? 163 : 139)); };
    across(7, 35, 10); down(35, 11, 25); across(19, 53, 26);
    map.set("detail", 35, 10, C(141)); map.set("detail", 35, 26, C(141));

    // Entrance
    map.stamp("detail", 10, 4, [[129], [153]], C); map.open(10, 5);
    heap(5, 7, coal); heap(15, 7, copper); lantern(13, 7); small(4, 13, M(249)); small(17, 13, M(252));
    map.set("detail", 6, 12, M(188)); map.set("detail", 14, 12, M(187));

    // The pithead: a winding tower beside the open shaft
    const tower = [0, 16, 32, 48, 64, 80, 96].map(row => [0, 1, 2, 3].map(i => row + i));
    map.stamp("above1", 39, 6, tower.slice(0, 5), M); map.stamp("solid", 39, 11, tower.slice(5), M); map.block(39, 11, 4, 2);
    map.stamp("path", 30, 12, [[464, 465, 466], [480, 481, 482], [496, 497, 498]], M); map.block(30, 12, 3, 3);
    lantern(33, 14); lantern(44, 12); heap(43, 7, iron); heap(29, 7, coal); small(45, 16, M(250)); small(28, 16, M(253));
    map.set("detail", 37, 15, M(187));

    // Stores
    map.stamp("above1", 5, 22, [[149, 150, 151]], M); map.stamp("solid", 5, 23, [[165, 166, 167]], M); map.block(5, 23, 3);
    heap(12, 29, bronze); heap(15, 23, silver); lantern(12, 23); small(4, 26, B(447)); small(4, 27, B(479));
    tall(17, 29, B(285), B(317)); tall(16, 29, B(285), B(317));
    map.stamp("detail", 13, 19, [[210, 211, 212], [226, 227, 228], [242, 243, 244]], M);

    // The junction
    heap(25, 23, iron); heap(37, 30, coal); lantern(33, 24); lantern(25, 29); small(39, 22, M(251)); small(24, 22, M(248));
    [[31, 28], [38, 23]].forEach(([x, y]) => map.set("detail", x, y, C(71)));
    map.set("detail", 30, 23, M(188));

    // Flooded gallery
    const water = new Area().rect(10, 38, 6, 4).rect(19, 36, 5, 4);
    blob(map, "path", water, { edge: 9, hole: 81, cols: 24, tile: C });
    water.each((x, y) => map.block(x, y));
    lantern(17, 39); lantern(29, 36); small(5, 35, M(252)); small(31, 42, M(249)); small(25, 42, M(253));
    tall(8, 36, C(133), C(157)); map.stamp("solid", 26, 41, [[279]], C); map.block(26, 41);
    [[7, 41], [18, 41], [26, 37]].forEach(([x, y]) => map.set("detail", x, y, C(71)));
    map.set("detail", 8, 39, C(95));

    // The gold seam
    heap(47, 22, gold); heap(53, 22, gold); heap(54, 29, gold); heap(47, 30, goldBox); lantern(50, 22); lantern(54, 26);
    map.set("detail", 52, 24, M(188)); map.set("detail", 49, 28, M(187));

    // The overseer's hall
    lantern(41, 37); lantern(49, 37); lantern(37, 43); lantern(54, 43); heap(37, 37, goldBox); heap(44, 43, gold); heap(47, 43, silver);
    [[39, 41], [52, 41], [42, 42]].forEach(([x, y]) => map.set("detail", x, y, C(71)));
    map.set("detail", 50, 42, C(95));
    map.stamp("detail", 54, 34, [[129], [153]], C); map.open(54, 35);

    for (let i = 0; i < 90; i++) {
        const x = Math.floor(random() * W), y = Math.floor(random() * H);
        if (["path", "solid", "detail", "collision", "above1"].some(l => map.get(l, x, y))) continue;
        map.set("detail", x, y, M(pick([400, 401, 406, 407, 410, 411])));
    }

    map.thing("spawn", "start", 10, 8);
    map.thing("spawn", "east", 54, 38);
    map.thing("exit", "forest", 10, 5, { action: "zone:forest", spawn: "start", label: "Back to the forest" });
    map.thing("exit", "road", 54, 35, { action: "map", spawn: "east", label: "Daylight" });

    const event = (name, kind, x, y, label, sprite = "") => map.thing("event", name, x, y, { kind, label, sprite });
    event("chest1", "chest", 5, 28, "Open the chest", "chest");
    event("chest2", "chest", 6, 42, "Open the chest", "chest");
    event("chest3", "chest", 55, 24, "Open the chest", "chest");
    event("campfire", "campfire", 28, 25, "Sit by the campfire", "campfire");
    event("shrine", "shrine", 30, 41, "Approach the shrine", "shrine");
    event("merchant", "merchant", 31, 8, "Talk to the peddler", "peddler");
    event("hideout", "hideout", 14, 21, "Crawl into the side tunnel");

    const foe = (monster, x, y) => map.thing("monster", monster, x, y, { monster });
    [["goblin", 22, 9], ["goblin", 42, 15], ["skeleton", 37, 8], ["goblin", 9, 18], ["skeleton", 14, 26], ["goblin", 8, 27], ["skeleton", 30, 29],
        ["golem", 36, 28], ["skeleton", 28, 33], ["skeleton", 17, 36], ["goblin", 7, 37], ["golem", 27, 39], ["goblin", 42, 26], ["golem", 51, 25],
        ["skeleton", 51, 33]].forEach(([id, x, y]) => foe(id, x, y));
    map.thing("boss", "mine_overseer", 45, 39, { monster: "mine_overseer" });
    map.save();
}

const BUILDERS = { town: buildTown, cave: buildCave, forest: buildForest, mines: buildMines };
const wanted = process.argv.slice(2);
(wanted.length ? wanted : Object.keys(BUILDERS)).forEach(name => { seed = 7; BUILDERS[name](); });
