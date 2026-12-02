# 🌴 Palm Harbor

A family-friendly island-colony strategy game for **2–4 players**, built with HTML and three.js.
Grow crops, build a cozy town, and sail your treasures away on the big ships.
A standard game lasts about **1 hour**. There is also a 30-minute quick mode and an 80-minute epic mode.

## Play

- **Online:** https://anuragag.github.io/Tools/palm_harbor/ (via GitHub Pages; see below)
- **Locally:** open `index.html` in a modern browser. It is a single file with no build step.
  three.js and the font load from a CDN, so you need an internet connection.

Works on phones and tablets in both portrait and landscape.
On a phone, use "Add to Home Screen" to get a full-screen app icon.

### Hosting on GitHub Pages

1. On GitHub, go to **Settings → Pages**.
2. Under **Build and deployment**, choose **Deploy from a branch**.
3. Pick the branch that contains `palm_harbor/` and the `/ (root)` folder, then click **Save**.
4. After a minute or two the game is live at `https://anuragag.github.io/Tools/palm_harbor/`.

## How you play together

- **Multiplayer:** hot-seat (pass-and-play). Players share one screen, such as a laptop, a tablet or a TV.
- **Computer captains:** you can fill any seat with an Easy bot or a Smart bot, so you can play solo or with a small group.
- Drag to spin the camera, scroll or pinch to zoom, and tap a captain's card to fly to their island.

## Rules in 30 seconds

Each round, captains take turns picking one **action card**. Everyone does that action, and the captain who picked it gets a bonus.

| Card | What happens | Picker bonus |
|---|---|---|
| 🧭 Explore | Everyone may claim a new field | +1 worker |
| 👥 Settlers | Everyone gets a worker | +1 more worker |
| 🔨 Build | Everyone may build one building | pays 1💰 less |
| 🧺 Harvest | Each field with a worker grows a crop | +1 crop |
| 💰 Market | Everyone may sell one crop | +1💰 |
| ⛵ Ship | Load crops onto ships, 1⭐ each | +1⭐ |

- Cards that nobody picks collect **lucky coins** for later.
- Crops: 🍌 1 · 🥥 2 · 🍍 3 · 🍫 4 coins.
- Each ship carries only one kind of crop. A full ship sails away and comes back empty.
- There are 11 buildings, and each one gives stars plus a special power. You can build up to 6.
- **Final score:** stars from shipping + stars from buildings + the Palace bonus + 1⭐ for every 3💰 you still have.

The full rules are in the in-game 📖 button.

## Dev / testing

- `index.html?demo` starts a game where 4 bots play each other.
- `index.html?demo&fast&rounds=8` runs the same bot game at high speed. Use it to smoke-test the rules engine.
