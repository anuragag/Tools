# Tessera

A turn-based tribe strategy game in the spirit of The Battle of Polytopia, built with three.js.
Open `index.html` in a browser. There is no build step and no server; three.js is vendored.

Explore through the fog, claim villages, grow cities, research, and take every rival city, or play for the highest score in 30 turns.

## Tribes

| Tribe | Always on | Power |
| --- | --- | --- |
| Emberkin | **Scorch**: struck enemies burn for two turns | **Wildfire**: ignite a forest, hurting enemies around it and leaving farmland |
| Tidewrought | **Amphibious**: walk, fight and heal in shallow water | **Surge**: flood a field, and whoever is on it |
| Mycelari | **Root network**: travel between your cities and forests; kills sprout Sporelings | **Overgrow**: raise a forest and root the enemy in it |
| Hourborn | **Rewind**: a dying unit snaps back to the capital, every other turn | **Second hour**: a unit acts twice |
| Zephyri | **Windwalk**: terrain never slows you; melee hits shove enemies back, except a garrison in its own city | **Updraft**: carry a unit up to 5 tiles, then attack |
| Gildmark | **Interest** on banked stars | **Bribe**: buy a weakened enemy unit |

Each tribe also starts knowing one skill, like every tribe in Polytopia.

## Rules

The rules follow The Battle of Polytopia as its [wiki](https://polytopia.fandom.com) describes them, checked against match replays and store screenshots:

- **Units**: Warrior 2 stars, Rider, Archer and Defender 3, Swordsman and Mind Bender 5, Catapult and Knight 8. Giants come only from city rewards. Damage, healing, zone of control and terrain cover use the same formulas.
- **Research**: 24 skills in five branches, costing `tier x cities + 4`, a third less with Philosophy.
- **Cities**: population, levels, rewards, unit limits, sieges, and roads, bridges or ports that link a city to the capital for +1 population at each end.
- **Sea**: units board at a port as a Raft, which cannot fight until refitted as a Scout, Rammer or Bomber.
- **Buildings**: farms, mines, huts, their mills and forges, markets, ports, four temples, and seven monuments earned by tasks. Forest can be cleared, burned or grown.
- **Map**: villages, ruins, starfish, corner lighthouses; resources stay hidden until the skill that shows them. Sizes 11, 14, 16 and 18.
- **First contact**: seeing another tribe for the first time pays 1 star plus 2 per 1,000 points of its score, up to 11.
- **Veterans** are promoted by choice after three kills.

Different on purpose: the six tribes with their passives and powers, their giants, and computer players that never get bonus stars.
Left out: the Diplomacy branch (Cloaks, embassies, peace treaties) and Polytopia's special tribes.
Where the wiki disagrees with itself: ocean travel comes with Sailing; temples score 100 points plus 50 every three turns, up to 300. From memory, not confirmed by the wiki: walls survive a capture, and giants count towards the unit limit.

## The units

Each tribe has its own build, face, headgear, weapons, mount and projectile, and its own way of standing still: Emberkin fidget for a fight, Mycelari nod off, Hourborn check the time, Gildmark toss a coin.
Every unit has a name and a quirk, and says something now and then (Menu, Unit chatter turns that off).
After its first victory a unit wears a red cape, and when one falls a neighbour calls its name.

Units are scaled to fit inside one tile (`SIZE` in `js/units.js`, enforced by a test). A ring in the owner's colour marks the tile a unit stands on, and a dotted trail shows where it just moved; a rival's trail stays until you act.
On a slow device the board drops sharpness first, then outlines and shadows. Animation respects the system's reduced-motion setting.

## The AI

It gets no bonus stars and no map knowledge: it plans from `Engine.viewFor()`, which blanks everything it has not explored.

- **Easy**: one noisy plan, careless about danger.
- **Normal**: one careful plan. It assigns units to goals over distance fields, weighs danger, and focuses fire. It buys whatever returns most per star, or saves for something better.
- **Hard**: drafts up to 18 whole-turn plans of differing temperament, simulates the enemy's best reply to each, and plays the one that leaves it best off.

Self-play on small mainland maps, seats swapped on each seed, same tribe on both sides:

| Match | Win rate | Games |
| --- | --- | --- |
| Normal against Easy | 93% | 60 |
| Hard against Easy | 98% | 60 |
| Hard against Normal | 65% | 80 |

Between tribes at equal level, win rates run from 46% to 61% over 270 games.

In the browser, each planning pass is capped at 120 ms (`AI.budget`), so on large late-game boards Hard considers fewer plans.

## Code

- `js/engine.js`: the rules. Pure state and events, with no DOM.
- `js/ai.js`: the computer players.
- `js/models.js`: procedural terrain, buildings and scenery.
- `js/units.js`: the characters: rigs, poses, names, lines and voices.
- `js/scene.js`: the board: lighting, water, combat choreography and camera.
- `js/ui.js`: menus, HUD and the turn loop.

```sh
node --test test/rules.test.js        # rules and tribe powers
node --test test/units.test.js        # unit sizes, poses, names and lines
node test/browser.js                  # real clicks in Chromium (needs Playwright)
open test/gallery.html                # every unit on one page (?blind=1 shuffles and hides the names)
node test/selfplay.js levels 40       # also: tribes, soak
node test/tune.js '{"army":2}' 100    # A/B test an AI weight against the current ones
```
