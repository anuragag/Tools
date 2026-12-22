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
| Zephyri | **Windwalk**: terrain never slows you; melee hits shove enemies back | **Updraft**: carry a unit up to 5 tiles, then attack |
| Gildmark | **Interest** on banked stars | **Bribe**: buy a weakened enemy unit |

## The AI

It gets no bonus stars and no map knowledge: it plans from `Engine.viewFor()`, which blanks everything it has not explored.

- **Easy**: one noisy plan, careless about danger.
- **Normal**: one careful plan. It assigns units to goals over distance fields, weighs danger, and focuses fire. It buys whatever returns most per star, or saves for something better.
- **Hard**: drafts up to 18 whole-turn plans of differing temperament, simulates the enemy's best reply to each, and plays the one that leaves it best off.

Self-play on small mainland maps, seats swapped on each seed, same tribe on both sides:

| Match | Win rate | Games |
| --- | --- | --- |
| Normal against Easy | 94% | 200 |
| Hard against Easy | 98% | 80 |
| Hard against Normal | 69% | 160 |

In the browser, each planning pass is capped at 120 ms (`AI.budget`), so on large late-game boards Hard considers fewer plans.

## Code

- `js/engine.js`: the rules. Pure state and events, with no DOM.
- `js/ai.js`: the computer players.
- `js/models.js`, `js/scene.js`: procedural low-poly models; the board, animation and camera.
- `js/ui.js`: menus, HUD and the turn loop.

```sh
node --test test/rules.test.js        # rules and tribe powers
node test/browser.js                  # real clicks in Chromium (needs Playwright)
node test/selfplay.js levels 40       # also: tribes, soak
node test/tune.js '{"army":2}' 100    # A/B test an AI weight against the current ones
```
