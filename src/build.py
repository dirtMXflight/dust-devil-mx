"""Assemble Dust Devil MX into one HTML file.

Usage (run from src/):
    python3 build.py "Dust Devil MX v9.html"        offline file: no network requests, online features off
    python3 build.py ../index.html --online          web copy: also loads online-config.js from next to it

Parts, in order: fonts.css (embedded woff2), style.css, body.html, three.js (r128),
g1_core.js, g2_game.js, g3_scene.js (the game), online_core.js (shared online layer,
game-agnostic) and dd_online.js (Dust Devil's adapter for it).

Optional: --rules <path to sky-spangled/src/firestore.rules.in> also writes firestore.rules
here with the pilot-name pattern filled in (the same way Sky Spangled's build.py does it),
so tests/mockfb.js can read the pattern from the built rules."""
import sys, re, os

out = sys.argv[1]
online = '--online' in sys.argv
rules_in = sys.argv[sys.argv.index('--rules') + 1] if '--rules' in sys.argv else None

fonts = open('fonts.css').read()
css = open('style.css').read()
body = open('body.html').read()
three = open('three.js').read()
meta = open('search_meta.txt').read().strip()
parts = ['g1_core.js', 'g2_game.js', 'g3_scene.js', 'online_core.js', 'dd_online.js']
game = ''.join(open(f).read() + '\n' for f in parts if os.path.exists(f))
# an inline script must never contain a closing script tag
assert '</script' not in three.lower() and '</script' not in game.lower()
ver = re.search(r"GAME_VERSION = '(v\d+)'", game).group(1)

html = ('<!doctype html><html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">'
        '<title>Dust Devil MX ' + ver + '</title>'
        '<meta name="claude:search" content="' + meta + '">'
        '<meta name="description" content="Dust Devil MX: a 3D arcade dirt bike racer with five maps, six vehicles, free roam and secrets. Runs offline in one file.">'
        '<style>\n' + fonts + css + '\n</style></head><body>\n' + body +
        '\n<script>\n' + three + '\n</script>\n' +
        ('<script src="online-config.js"></script>\n' if online else '') +
        '<script>\n' + game + '\n</script>\n</body></html>\n')
open(out, 'w').write(html)
print(out, len(html) // 1024, 'KB', ver, 'online' if online else 'offline')

if rules_in and 'const NAME_TITLES' not in game:
    print('rules skipped: no word lists yet')
elif rules_in:
    # the pilot-name pattern comes from the shared word lists in online_core.js (identical to Sky Spangled's g5_online.js)
    lists = {k: re.findall(r"'([A-Za-z]+)'", re.search(r'const ' + k + r' = \[(.*?)\];', game, re.S).group(1)) for k in ('NAME_TITLES', 'NAME_ADJ', 'NAME_NOUN')}
    pattern = ('^((' + '|'.join(lists['NAME_TITLES']) + ') )?(' + '|'.join(lists['NAME_ADJ']) + ') ('
               + '|'.join(lists['NAME_NOUN']) + ')( ([2-9]|[1-9][0-9]))?$')
    open('firestore.rules', 'w').write(open(rules_in).read().replace('NAME_PATTERN_HERE', pattern))
    print('firestore.rules written')
