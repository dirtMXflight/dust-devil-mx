# Dust Devil MX

A 3D dirt bike racing game in one HTML file: five maps (forest, desert, night stadium, open prairie and the hilly seaside town of Bay City), six vehicles, races against five computer riders, free roam with coins, items and secrets, Levels mode (12 levels in three cups, from flat track to a hare scramble, with two maps of its own), and keyboard or touch controls.

**Play:** https://dirtmxflight.github.io/dust-devil-mx/

## What's here

| Path | What it is |
|---|---|
| `index.html` | The whole game in one file (the web copy, built from `src/`) |
| `online-config.js` | Firebase settings for the leaderboards. Not secret: the database rules protect the data |
| `src/` | Source parts. From `src/`: `python3 build.py "Dust Devil MX v10.html"` builds the offline file (no network requests); `python3 build.py ../index.html --online` builds the web copy |
| `src/g4_levels.js` | Levels mode: the 12 levels, their pickups, scoring and stars, and the level map. The two level-only maps (County Fair Oval, Hare Hollow) are `LEVEL_TRACKS` in `g1_core.js`, kept out of `TRACKS` so the menu and the online boards never see them. Levels never post online |
| `src/dd_online.js` | Dust Devil's adapter for the shared online layer: its collections, minimum times, ghosts and challenge links |
| [arcade-online](https://github.com/dirtMXflight/arcade-online) `online_core.js` | The shared online layer (names, boards, devices, leaderboard, moderator page, tips), used by both games. Clone that repo next to this one: the build reads `../../arcade-online/online_core.js` (or `--core PATH`, or `ARCADE_ONLINE_CORE`) and stamps the core version and short SHA-256 into the HTML. Change it only in arcade-online |
| `tests/` | Dust Devil's own headless Chrome tests (the shared kit and Firebase mock are in arcade-online/kit) |
| `release.json` | How to build and test this game, read by `arcade-online/kit/release.py` |

## Online

Dust Devil MX shares a Firebase project with [Sky Spangled](https://github.com/dirtMXflight/sky-spangled): the same rider names, special boards and recovery codes work in both games. The database rules for both games live in one file, `src/firestore.rules.in` in the Sky Spangled repo, and its `docs/ONLINE-PLAYBOOK.md` describes the whole setup.

Dust Devil's own data: `boards/{board}/dd_<track>_<speed>_<keys|touch>/{rider}` best times, `chd/{id}` challenge ghosts and `config/ddmx` (minimum version).

## Testing

One command builds both copies and runs every test (needs `arcade-online` and `sky-spangled` cloned next to this repo, and `pip install playwright pillow`):

```
python3 ../arcade-online/kit/release.py                  # build, run everything, print the pass/fail table
python3 ../arcade-online/kit/release.py --only phone     # just some tests (ids in release.json)
python3 ../arcade-online/kit/release.py --list           # the test ids
```

The tests are listed in `release.json`. This repo keeps Dust Devil's own tests in `tests/` (races, offline file, keyboard unchanged from the last release, phones, tablets, the online flow, and the red team for Dust Devil's own database paths). The shared ones (Firebase mock, Play now, Launch Pad links, the shared red team and the test helpers) live in [arcade-online/kit](https://github.com/dirtMXflight/arcade-online/tree/main/kit). GitHub Actions runs the same check on every pull request and push to main. Release steps: [arcade-online/RELEASE.md](https://github.com/dirtMXflight/arcade-online/blob/main/RELEASE.md).

## Privacy

Rider names are generated from word lists. The boards store the made-up name, best times, vehicle, map, keyboard or touch, and dates. No real names, email, phone numbers, locations or chat. See the Privacy button in the game menu.
