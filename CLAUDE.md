# Dragon's Reckoning

A turn-based browser RPG in plain HTML, CSS and JavaScript, also wrapped as an Android app with Capacitor. No bundler or build step. The one library is Phaser 3.90, vendored in `js/vendor/` and used only to draw the walkable maps (the npm packages are only Capacitor tooling). Town and all five zones are walkable; the text screens remain as a fallback for when the maps cannot run. Fights are turn-based everywhere, by the user's choice. [README.md](README.md) has the player-facing rules and numbers; keep it in step when mechanics change.

## Rules

- **Never build the APK on your own.** The Android builder is on another PC. Do not run Gradle (`gradlew`, `assembleDebug`) or `npm run android:sync` unless the user explicitly says to create the APK. They only say that on the PC with the builder; then follow the `create-apk` skill (`.claude/skills/create-apk/SKILL.md`), which syncs and builds on that PC. Finishing a feature is not a reason to build. Change the web game, test it in Node and a browser, and leave `android/` and `www/` alone.

## Commands

```bash
npm test               # smoke test, needs only Node; run after every change to js/
npm start              # npx serve . (opening index.html directly also works)
node scripts/build-maps.js [town] [cave] [forest] [mines] [peaks] [lair]   # regenerates js/maps/*.js, OVERWRITING edits made in Tiled

# Only when the user asks for an APK, on the builder PC (see Rules and the create-apk skill):
npm run android:sync   # copy the game into www/, then into android/
cd android && ./gradlew assembleDebug   # JAVA_HOME = Android Studio's jbr; see README
```

There is no linter, formatter or type checker.

## Architecture

`index.html` loads these classic scripts. They are **not modules**: every top-level name is a shared global, and load order matters.

| Order | File | Role |
| --- | --- | --- |
| 0 | `js/vendor/phaser.min.js`, `js/maps/*.js` | Phaser, and the maps as `TileMaps[name]` |
| 1 | `js/data.js` | Static tables and tuning: `ITEMS`, `MONSTERS`, `ZONES`, `SKILLS`, `DRAGON`, `PERKS`, `QUESTS`, `ACHIEVEMENTS`, drop odds, XP curve |
| 2 | `js/state.js` | Globals `player` and `battle`; save/load, gear and bag, derived stats, XP, zone locks, drops, perks, bounties, achievement checks |
| 3 | `js/audio.js` | `sfx`: synthesized effects and generative music (no audio files) |
| 4 | `js/sprites.js` | `SPRITES` (what each character is drawn from), `sprites` (loads and combines sheets), `battlers` (plays them on the battle stage) |
| 5 | `js/ui.js` | DOM rendering, action buttons, list panels, log, toasts, keyboard input. Never changes game state |
| 6 | `js/fx.js` | `fx`: shake, flashes, floating numbers, sprite animations, overlays. Also defines `onHealthChanged` |
| 7 | `js/combat.js` | `startBattle`, turn loop, skills, statuses, enemy intents, Dragon AI, win/lose |
| 8 | `js/world.js` | `world`: the Phaser scene, walking, roaming monsters, things to use. Decides no game rules |
| 9 | `js/main.js` | All non-combat screens, exploration events, New Game+; starts the game with `titleScreen()` |

### Screens

There is no router. A screen is a function (`town`, `shopScreen`, `zoneScreen`, `heroScreen`...) that calls:

- `setText(...)` for the narrative line
- `setActions([{ label, hint, onClick, kind, disabled }])` for the buttons; the first nine get keys 1-9
- optionally `showListPanel(sections)` or `showPanelHtml(html)`, and `hideInventory()` to clear that panel

After changing state, call `render()` (HUD and battle stage), then re-call the screen function to refresh its lists. Screens you can reach from several places take a `back` callback.

### Walkable maps

- `world.enter(name)` shows a map, or returns `false` when it cannot (in the tests, or if Phaser is missing); callers then fall back to the text menu. Keep both paths working: `town()` / `townMenu()`, and the text half of `zoneScreen()`.
- `setActions()` means "a new screen", so it hides the map through `world.pause()`. `drawActions()` only redraws the buttons; only `world.js` should use it.
- Reaching something calls `runWorldAction("verb:id")` in `main.js` (`shop`, `inn`, `bounties`, `map`, `town`, `zone`, `talk`, `boss`). Touching a monster calls `startBattle`. After a fight or a screen, `world.enter()` brings the map back as it was left.
- Maps are in Tiled's JavaScript format. Tile layers: ground, path, detail, solid (under the hero), above1-3 (over the hero), collision (any tile blocks). Objects in `things` have type spawn, exit, door, npc, monster, event, boss or light. An exit to another map arrives at the spawn named after the map being left, or at `start`.
- Chests, shrines and campfires are recorded in `player.eventsUsed` and refill after `EVENT_REFILL_KILLS` kills (`eventReady`, `markEventUsed`).
- Beaten bosses leave the map (`world.bossFell`) and return after `BOSS_RESPAWN_MS` or on re-entry (`returnBosses`). `bossFallenScreen()` counts down `BOSS_TOWN_SECONDS` to town; it stops when `screenSerial` changes, which every `drawActions()` does. The Dragon goes to `victoryScreen()` instead, with no countdown.
- `worldMap(zoneId)` is the map opened from inside a zone, with a way back; `worldMap()` is the one on the road.
- `MOODS` in `world.js` gives a map a colour tint, drifting fog, falling snow, rising embers or a lamp for the hero; `CHASE_SPEED` sets how fast each monster chases.
- Never read sheet pixels back (`getImageData`, WebGL textures from files): on `file://` the images taint the canvas. `world.js` uses Phaser's canvas renderer there for that reason.
- `world.debug()` gives the scene and hero for poking about in the browser console.

### State

- `player` is a plain JSON-serializable object. `battle` is the current fight, or `null` when there is none.
- `player.gear` holds instances `{ uid, id, durability, rarity? }`, and `player.equipment` maps slot to `uid`. `player.bag` maps consumable id to quantity. Read gear stats through `gearView(piece)` or `equipped(slot)`, which apply rarity; raw `ITEMS` values do not.
- Change vitals through `changeHealth(delta, cause)` and `changeGold(delta)`: they clamp, and `changeHealth` triggers the hurt/heal effects (`"silent"` suppresses the heal effects). Gold floats need a separate `fx.gold(delta)`.
- Derived stats (`playerAttack`, `playerDefense`, `playerCritChance`, `passiveValue`) are computed on demand, except `player.maxHealth`, which is stored and must be refreshed from `playerMaxHealth()`.

### Combat round

`playerTurn(action)` sets `battle.busy` → player acts → 900 ms timer → `enemyTurn` (or `dragonTurn`) carries out `battle.intent` → `endEnemyTurn` ticks statuses, refills focus, plans the next intent and clears `busy`.

- Enemies commit to an intent a round ahead, and the UI shows it. A new enemy move needs planning (`planIntent`/`planDragon`), display (`intentInfo`) and execution.
- Statuses live in `battle.statuses` as turns remaining, and tick at the end of every round, including the one they were applied in. Player attack buffs therefore get one extra turn (see `useItemInCombat`). `stun` does not tick; it is consumed when it skips a turn.
- `lose()` may revive the hero (Phoenix Feather) and continue the fight, so return straight after calling it.

### Saves

- One localStorage slot, `dragons-reckoning-save-v1`. `town()`, `zoneScreen()`, `victoryScreen()` and ordinary wins save. `saveGame()` refuses during a fight.
- Loading merges over `newPlayerShape()`, then `sanitizePlayer()` repairs bad values. **A new `player` field needs all three**: `newPlayer()`, `newPlayerShape()` and `sanitizePlayer()`.
- JSON turns `Infinity` into `null`; `sanitizePlayer` restores it for unbreakable gear.
- Renaming or removing an item id silently drops it from existing saves.

## Adding content

- **Item**: add to `ITEMS`. `price > 0` puts it in the shop; weapons and armor also join the loot pool. Tier sets the unlock level, and `ngOnly` limits it to New Game+. A new `passive` does nothing until code reads it with `passiveValue(name)`.
- **Monster**: add to `MONSTERS`, reference it from a zone, give it a `MONSTER_GLYPHS` emoji, and add its animations to `SPRITES` in `sprites.js` (without them the fight shows the emoji). LPC sheets have rows up, left, down, right; other packs differ, so check the sheet. The harpy and frost giant are assembled from LPC body parts (`packed` in `sprites.js`); the parts are in `package/monsters/harpy-and-giant/`. The Dragon's summoned add uses the id `drake_whelp`.
- **Weapon or armor look**: `HERO_WEAPONS` and `OUTFITS` in `sprites.js`, keyed by item id.
- **Art**: put the used files in `img/`, and credit them in both `img/CREDITS.md` and `CREDITS` in `data.js`. The licences require it.
- **Trait**: `TRAIT_LABELS`, plus behaviour in `applyEnemyTraits`, `applyReflect` or `planIntent`.
- **Zone**: `ZONES` (order defines progression, since each needs the previous boss dead), `ZONE_GLYPHS`, `MAP_NODES`, a `.stage[data-zone="..."]` colour in the CSS, and an `ARENAS` entry in `sprites.js` for the battle floor and wall. To make it walkable, add a map in `scripts/build-maps.js` (or Tiled), load it in `index.html`, set `map` on the zone, and add any new tileset to `TILESETS` in `world.js`.
- **Skill**: `SKILLS` and `SKILL_ORDER`, a case in `playerTurn`, and its hint in `showBattleActions`.
- **Achievement**: `ACHIEVEMENTS` in `data.js` and a condition in `ACHIEVEMENT_CHECKS` in `state.js`. Without the condition it never unlocks.
- **Exploration event**: `EVENT_WEIGHTS` and a branch in `zoneEvent`. The merchant is the fall-through case, so new branches go above it.

## Conventions and pitfalls

- Put tuning numbers in `data.js` rather than inline.
- Top-level names must be unique across all files; a duplicate `const` or `let` stops the whole script from loading.
- `titleScreen()` runs partway through `main.js`, before the event, bounty and hero sections. A top-level `const`/`let` below that call is not initialized yet if the title screen uses it.
- `showPanelHtml` and `fx.overlay` insert raw HTML: use `escapeHtml` on dynamic text. `setText`, `log`, `setActions` and `showListPanel` are already safe.
- Later sections of `css/style.css` override earlier ones (`@keyframes sprite-lunge` is defined twice and the second wins). Search the whole file before editing a rule.
- `fx` finds the gold card by position (the third `.stat-card` in `#hud`), so reordering the HUD breaks it.
- Effects must respect `prefers-reduced-motion`, and storage and audio calls must tolerate being unavailable.
- Never edit `www/`; it is generated. Edit the root files; the sync step runs only when the user asks for an APK.

## Testing

`test/smoke.js` runs all the scripts in a Node VM against a stub DOM: map and sprite file checks (everything on a map must be reachable), 760 random-bot fights, a careful bot against the Dragon, then the shops, perks, bounties, events, saves and New Game+. It prints Dragon win rates, a quick check on balance changes (roughly 70-85% when this was written).

The stub accepts any DOM call and runs timers immediately, so the test cannot catch wrong selectors, layout, CSS, animation or timing problems. Check those in a browser, including below 820px, where the mobile layout applies. It also never runs Phaser, so walking, touch and the switch between map and fight need a browser too, over `npm start` and by opening `index.html` directly. A new script file must be added to both `index.html` and `SCRIPTS` in the test (maps are found on their own).

## Not part of the app

`package/` (67 MB) holds the original third-party art packs. The game never loads from it: the files in use were copied to `img/`, and the rest is spare. Characters, monsters and tiles are in the Liberated Pixel Cup (LPC) style: mostly 64x64 character frames on 32x32 tiles. `package/SOURCES.md` lists each pack's page, authors and licence. Update it when adding packs.
