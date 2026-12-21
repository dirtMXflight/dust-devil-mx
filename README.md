# Dust Devil MX

A 3D dirt bike racing game in one HTML file: five maps (forest, desert, night stadium, open prairie and the hilly seaside town of Bay City), six vehicles, races against five computer riders, free roam with coins, items and secrets, and keyboard or touch controls.

**Play:** https://dirtmxflight.github.io/dust-devil-mx/

## What's here

| Path | What it is |
|---|---|
| `index.html` | The whole game in one file (the web copy, built from `src/`) |
| `online-config.js` | Firebase settings for the leaderboards. Not secret: the database rules protect the data |
| `src/` | Source parts. From `src/`: `python3 build.py "Dust Devil MX v9.html"` builds the offline file (no network requests); `python3 build.py ../index.html --online` builds the web copy |
| `src/online_core.js` | The shared online layer (names, boards, devices, leaderboard, moderator page, tips). Game-agnostic, so other games can reuse it |
| `src/dd_online.js` | Dust Devil's adapter for it: its collections, minimum times, ghosts and challenge links |
| `tests/` | Headless Chrome tests and `mockfb.js`, a local Firebase stand-in that mirrors the shared rules |

## Online

Dust Devil MX shares a Firebase project with [Sky Spangled](https://github.com/dirtMXflight/sky-spangled): the same rider names, special boards and recovery codes work in both games. The database rules for both games live in one file, `src/firestore.rules.in` in the Sky Spangled repo, and its `docs/ONLINE-PLAYBOOK.md` describes the whole setup.

Dust Devil's own data: `boards/{board}/dd_<track>_<speed>_<keys|touch>/{rider}` best times, `chd/{id}` challenge ghosts and `config/ddmx` (minimum version).

## Testing

```
tests/run_build.sh                 # offline file, web copy and rules into build/
tests/servers.sh                   # mock Firebase on :9150, web server on :9160
python3 tests/t_race.py            # every track x speed on autopilot
python3 tests/t_phone.py           # 10 phone sizes x race / free roam / UFO
python3 tests/t_tablet.py          # iPad, iPad mini, iPad Pro, Galaxy, Fire
python3 tests/t_offline.py         # no network requests offline; keyboard play same as v8
python3 tests/t_online.py          # the whole online flow against the mock
python3 tests/t_redteam.py         # a hacked client against the rules mirror
```

## Privacy

Rider names are generated from word lists. The boards store the made-up name, best times, vehicle, map, keyboard or touch, and dates. No real names, email, phone numbers, locations or chat. See the Privacy button in the game menu.
