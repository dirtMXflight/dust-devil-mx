"""Assemble Dust Devil MX into one HTML file.

Usage (run from src/):
    python3 build.py "Dust Devil MX v10.html"       offline file: no network requests, online features off
    python3 build.py ../index.html --online          web copy: also loads online-config.js from next to it
    --core PATH      the shared online layer (default: ../../arcade-online/online_core.js, a clone of
                     https://github.com/dirtMXflight/arcade-online next to this repo; or set ARCADE_ONLINE_CORE)

Parts, in order: fonts.css (embedded woff2), style.css, body.html, three.js (r128),
g1_core.js, g2_game.js, g3_scene.js, g4_levels.js (the game; part 4 is Levels mode), online_core.js (the shared online layer from
arcade-online, game-agnostic; never edited in this repo) and dd_online.js (Dust Devil's adapter for it).
The core's version and a short SHA-256 are printed and stamped into the HTML.

Optional: --rules <path to sky-spangled/src/firestore.rules.in> also writes firestore.rules
here with the pilot-name pattern filled in (the same way Sky Spangled's build.py does it),
so tests/mockfb.js can read the pattern from the built rules."""
import sys, re, os, hashlib

args = sys.argv[1:]
out = args[0]
online = '--online' in args
rules_in = args[args.index('--rules') + 1] if '--rules' in args else None
here = os.path.dirname(os.path.abspath(__file__))
src = lambda f: open(os.path.join(here, f)).read()

# the shared online layer lives in arcade-online; this repo never keeps its own copy
core_path = (args[args.index('--core') + 1] if '--core' in args
             else os.environ.get('ARCADE_ONLINE_CORE') or os.path.join(here, '..', '..', 'arcade-online', 'online_core.js'))
if not os.path.isfile(core_path):
    sys.exit('Missing the shared online layer: clone https://github.com/dirtMXflight/arcade-online next to this repo, '
             'or pass --core PATH (looked for ' + core_path + ')')
core = open(core_path).read()
core_ver = (re.search(r'core version ([0-9.]+)', core) or [None, '?'])[1]
core_sha = hashlib.sha256(core.encode()).hexdigest()[:12]

fonts = src('fonts.css')
css = src('style.css')
body = src('body.html')
three = src('three.js')
meta = src('search_meta.txt').strip()
game = (''.join(src(f) + '\n' for f in ['g1_core.js', 'g2_game.js', 'g3_scene.js', 'g4_levels.js'])
        + '/* online_core.js ' + core_ver + ' (sha256 ' + core_sha + ') from github.com/dirtMXflight/arcade-online */\n' + core + '\n'
        + src('dd_online.js') + '\n')
# an inline script must never contain a closing script tag
assert '</script' not in three.lower() and '</script' not in game.lower()
ver = re.search(r"GAME_VERSION = '(v\d+)'", game).group(1)

html = ('<!doctype html><html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">'
        '<title>Dust Devil MX ' + ver + '</title>'
        '<meta name="claude:search" content="' + meta + '">'
        '<meta name="description" content="Dust Devil MX: a 3D arcade dirt bike racer with five maps, six vehicles, 12 levels, free roam and secrets. Runs offline in one file.">'
        '<style>\n' + fonts + css + '\n</style></head><body>\n' + body +
        '\n<script>\n' + three + '\n</script>\n' +
        ('<script src="online-config.js"></script>\n' if online else '') +
        '<script>\n' + game + '\n</script>\n</body></html>\n')
open(out, 'w').write(html)
print(out, len(html) // 1024, 'KB', ver, 'online' if online else 'offline', '| online_core', core_ver, core_sha)

if rules_in:
    # the pilot-name pattern comes from the shared word lists in online_core.js (identical to Sky Spangled's g5_online.js)
    lists = {k: re.findall(r"'([A-Za-z]+)'", re.search(r'const ' + k + r' = \[(.*?)\];', game, re.S).group(1)) for k in ('NAME_TITLES', 'NAME_ADJ', 'NAME_NOUN')}
    pattern = ('^((' + '|'.join(lists['NAME_TITLES']) + ') )?(' + '|'.join(lists['NAME_ADJ']) + ') ('
               + '|'.join(lists['NAME_NOUN']) + ')( ([2-9]|[1-9][0-9]))?$')
    open(os.path.join(here, 'firestore.rules'), 'w').write(open(rules_in).read().replace('NAME_PATTERN_HERE', pattern))
    print('firestore.rules written')
