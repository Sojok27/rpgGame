# Dragon's Reckoning

A browser text RPG built with plain HTML, CSS and JavaScript. No build step, no dependencies.

Arm yourself at the market, fight through five zones, and climb to the Dragon's Lair for a three-phase final boss that changes tactics as it bleeds.

## Run it

Open `index.html` directly in a browser, or serve the folder so autosave works consistently across browsers:

```bash
python3 -m http.server 47311
# or
npx serve .
```

Then visit `http://localhost:47311`.

## How to play

- Click an action or press its number key (1-9).
- **Market**: Blacksmith (weapons, armor), Trinket Trader (one accessory with a passive), Apothecary (potions and combat consumables). Higher tiers unlock at levels 4, 8 and 12.
- **Inventory**: equip, unequip, sell (50% of price) and use items.
- **Inn**: full heal for gold.
- **Set Out**: five zones gated by level — The Cave (1), Haunted Forest (4), Abandoned Mines (8), Frozen Peaks (12), Dragon's Lair (15). Each has random encounters and a boss.
- Progress autosaves whenever you are safely out of combat. Dying lets you return to the last autosave.

## Presentation

- Every enemy has a portrait that reacts to combat: slash streaks and a white-flash recoil when struck, a lunge when it attacks, a green pulse when it heals, and a collapse-and-fade on death. The Dragon hovers while airborne, glows red when enraged, and pulses while charging an Inferno.
- Floating damage numbers (gold for crits, orange for fire, green for poison and heals), screen shake, and edge flashes on hits.
- Illustrated full-screen "You Died" and "Victory" sequences.
- Sound effects are synthesized live with the Web Audio API, so there are no audio files to load. Toggle with the Sound button or the `M` key; the choice is remembered.
- Respects `prefers-reduced-motion`.

To swap in your own monster art, drop a square image at `img/monsters/<monster id>.jpg` (ids are the keys of `MONSTERS` in `js/data.js`). To replace a sound, edit its recipe in `js/audio.js`.

## Combat

| Action | Effect |
| --- | --- |
| Attack | 85% to hit, can crit (1.75x) |
| Heavy Strike | 65% to hit, 1.8x damage, +10% crit, wears the weapon twice |
| Defend | Halves incoming damage, recovers a little health, prevents stun, halves fire |
| Use Item | Potions, antidote, smoke bomb, strength elixir, fire ward |
| Flee | Chance based on level and dodge; impossible against bosses |

Weapons have durability and break at zero. Enemies have traits: venom, fire, chilling (stun), double strike, lifesteal, pickpocket, reflect, self-heal, and armor.

## The Dragon

- **Phase 1 (above 60% health)**: claws and fire breath.
- **Phase 2 (60%–25%)**: takes flight — your hits land less often — summons a Drake Whelp, uses Tail Sweep (stun) and Roar (weakens you).
- **Phase 3 (below 25%)**: enrages (1.5x damage), heals once, and every third turn charges an **Inferno** that deals 70% of your max health unless you Defend or use a Fire Ward.

The Dragon scales with your level above 15 and cannot be fled. Beating it unlocks New Game+, which keeps your hero but makes every enemy tougher and more rewarding.

## Project layout

```
index.html        page structure
css/style.css     theme, responsive layout, animations
img/hero.jpg      background artwork
img/monsters/     one portrait per enemy, named by monster id
img/death.jpg     game-over illustration
img/victory.jpg   victory illustration
js/data.js        items, enemies, zones, boss tuning
js/state.js       player state, inventory, derived stats, save/load
js/audio.js       Web Audio sound-effect synthesizer and mute toggle
js/ui.js          rendering (HUD, actions, panels, log, keyboard)
js/fx.js          screen shake, flashes, floating numbers, sprite and overlay animations
js/combat.js      turn loop, statuses, enemy traits, Dragon AI
js/main.js        screens: title, town, market, inventory, map, victory, death
```
