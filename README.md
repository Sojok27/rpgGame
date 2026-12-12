# Dragon's Reckoning

A browser RPG built with plain HTML, CSS and JavaScript. No build step, no dependencies.

Arm yourself at the market, fight through five zones, and climb to the Dragon's Lair for a three-phase final boss that changes tactics as it bleeds.

## Run it

Open `index.html` directly in a browser, or serve the folder so autosave works consistently across browsers:

```bash
python3 -m http.server 47311
# or
npx serve .
```

Then visit `http://localhost:47311`.

## Test it

```bash
npm test
```

This needs only Node. It loads the game scripts in page order against a stub page, checks that nothing is missing or duplicated, plays several hundred fights with a bot, and walks through the shops, inventory, perks, bounties, exploration events, New Game+ content and the save system.

## Android app

The game is wrapped as an Android app with [Capacitor](https://capacitorjs.com), which runs the same HTML, CSS and JavaScript inside a WebView. The Android project lives in `android/`.

You need Android Studio, which provides Java and the Android SDK. The project needs SDK Platform 36 and Build-Tools 35. Then build a debug APK:

```bash
npm install
npm run android:sync          # copies the game into www/ and into the Android project
cd android
# Point Gradle at Android Studio's Java (PowerShell: $env:JAVA_HOME = "...")
export JAVA_HOME="C:/Program Files/Android/Android Studio/jbr"
./gradlew assembleDebug
```

The APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`. Copy it to your phone and open it to install; Android will ask you to allow installing apps from that source. Run `npm run android:sync` again after any change to the game before rebuilding.

The Gradle wrapper is set to 9.1.0 because Android Studio's bundled Java is version 25, which older Gradle versions cannot run on.

## How to play

- Click an action or press its number key (1-9). `M` toggles sound effects, `N` toggles music.
- **Market**: Blacksmith (weapons, armor, and repairs for worn weapons), Trinket Trader (one accessory with a passive), Apothecary (potions and combat consumables). Higher tiers unlock at levels 4, 8 and 12.
- **Inventory**: equip, unequip, sell (50% of price, less for worn weapons) and use items. Gear in your pack shows how it compares with what you have equipped, and the Skills list shows what you have unlocked.
- **Exploring**: about one Explore in five finds something other than a fight — a chest (treasure or a trap), a shrine (healing, or a blessing that starts your next fight at full focus), a campfire (rest or tend your weapon), a travelling merchant, or a gambler's hideout.
- **Achievements**: sixteen of them, announced as they unlock.
- **Loot**: enemies sometimes drop weapons and armor in Fine, Rare or Epic quality (+15%, +30%, +50% power or defense). Every boss drops a Rare or Epic piece the first time it falls.
- **Inn**: full heal for gold.
- **Bounty Board**: take up to two bounties ("Slay 3 × Dire Wolf") and collect gold and XP when they are done.
- **Hero**: spend perk points and review achievements. Every level after the first grants one perk point: Might (+2 attack), Vigor (+12 max health), Guard (+1 defense) or Precision (+2% crit).
- **Set Out**: an illustrated map of five zones — The Cave (1), Haunted Forest (4), Abandoned Mines (8), Frozen Peaks (12), Dragon's Lair (15). Each has random encounters and a boss. A zone opens when you reach its level and have beaten the previous zone's boss. Bosses can be fought again, for 35% of the rewards.
- Progress autosaves whenever you are safely out of combat. Dying returns you to the last autosave at the cost of 20% of your gold.

## Presentation

- Every enemy has a portrait that reacts to combat: slash streaks and a white-flash recoil when struck, a lunge when it attacks, a green pulse when it heals, and a collapse-and-fade on death. The Dragon hovers while airborne, glows red when enraged, and pulses while charging an Inferno.
- Fights play out on a stage: your hero on the left, the enemy on the right, with a backdrop for each zone. Both sides breathe while idle, the hero steps into each swing, and health bars leave a pale trail that drains after a hit.
- Floating damage numbers (gold for crits, orange for fire, green for poison and heals), screen shake, and edge flashes on hits.
- Illustrated full-screen "You Died" and "Victory" sequences.
- Sound effects and music are synthesized live with the Web Audio API, so there are no audio files to load. The music is generative, with a different mood for the title, town, wilds, battles and bosses. Toggle effects with the Sound button or `M`, and music with the Music button or `N`; both choices are remembered.
- On small screens the actions sit in a bar pinned to the bottom, and the stat cards step aside during a fight.
- Respects `prefers-reduced-motion`.

The background, death and victory scenes are hand-written SVG files in `img/`. Monsters have no image files yet, so the game draws a generated portrait for each one (an emoji on a coloured tile).

To add monster art, drop a square image at `img/monsters/<monster id>.jpg` (ids are the keys of `MONSTERS` in `js/data.js`). To replace a sound, edit its recipe in `js/audio.js`.

## Combat

| Action | Effect |
| --- | --- |
| Attack | 85% to hit (never misses below 20% health), can crit (1.75x) |
| Defend | Halves incoming damage, recovers a little health and an extra point of focus, prevents stun |
| Use Item | Potions, antidote, smoke bomb, strength elixir, fire ward |
| Flee | Chance based on level and dodge; impossible against bosses |

**Focus and skills.** You start each fight with 2 focus (maximum 5) and regain 1 per round, or 2 if you Defended. Skills spend it:

| Skill | Unlocks | Focus | Effect |
| --- | --- | --- | --- |
| Heavy Strike | Level 1 | 2 | 65% to hit, 1.8x damage, +10% crit, wears the weapon twice |
| Stunning Blow | Level 3 | 2 | 80% to hit, 0.8x damage; the enemy loses its next move (bosses deal half damage instead) |
| Second Wind | Level 6 | 3 | Heal 25% of max health and cure poison and burn |
| Finisher | Level 10 | 3 | 1.2x damage, or 2.5x against a target below 30% health |

**Enemy intents.** Each enemy shows what it will do next. Most attacks are ordinary, but every enemy sometimes winds up a **crushing blow** (1.8x damage): Defend through it or cancel it with a Stunning Blow.

Weapons have durability and break at zero; the blacksmith repairs them. Enemies have traits: venom, fire, chilling (stun), double strike, lifesteal, pickpocket, reflect, self-heal, and armor.

## The Dragon

- **Phase 1 (above 60% health)**: claws and fire breath.
- **Phase 2 (60%–25%)**: takes flight — your hits land less often — summons a Drake Whelp, uses Tail Sweep (stun) and Roar (weakens you).
- **Phase 3 (below 25%)**: enrages (1.5x damage), heals once, and every third turn charges an **Inferno** that deals 70% of your max health unless you Defend or use a Fire Ward.

The Dragon scales with your level above 15 and cannot be fled. Beating it unlocks New Game+, which keeps your hero but makes every enemy tougher and more rewarding. New Game+ also adds:

- **Elite enemies**: one ordinary enemy in five is an Elite with 40% more health, 30% more attack, double rewards and a guaranteed gear drop.
- **New market stock** at level 18: the Starfall Blade, Aegis Plate, and the Phoenix Feather, which revives you once per fight at 30% health.

## Project layout

```
index.html        page structure
css/style.css     theme, responsive layout, animations
img/hero.svg      background artwork
img/death.svg     game-over illustration
img/victory.svg   victory illustration
img/monsters/     optional: one portrait per enemy, named by monster id
js/data.js        items, enemies, zones, skills, perks, rarities, achievements, boss tuning
js/state.js       player state, inventory, derived stats, perks, bounties, achievements, save/load
js/audio.js       Web Audio sound effects, generative music, and their toggles
js/ui.js          rendering (HUD, actions, panels, log, keyboard)
js/fx.js          screen shake, flashes, floating numbers, sprite and overlay animations
js/combat.js      turn loop, focus and skills, enemy intents, statuses, Dragon AI
js/main.js        screens: title, town, market, inventory, bounty board, hero, map, events, victory, death
test/smoke.js     the smoke test run by `npm test`
```
