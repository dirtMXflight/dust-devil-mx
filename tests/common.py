"""Dust Devil MX test setup. The shared helpers (Chrome, Checks, device(), the mock, phone and tablet
sizes, layout and keyboard checks) live in arcade-online/kit/arcadetest.py; this file finds them and
adds the Dust Devil paths.

Builds live in ../build (made by arcade-online/kit/release.py). Online tests use the web copy at
ARCADE_SITE (default http://127.0.0.1:9160/index.html) and kit/mockfb.js at ARCADE_MOCK (:9150).
The draw loop is stopped in every test (loopOn = false) and update(1/60) is stepped by hand,
so results don't depend on how fast the test machine renders."""
import glob, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
KIT = os.environ.get('ARCADE_KIT') or os.path.normpath(os.path.join(HERE, '..', '..', 'arcade-online', 'kit'))
if not os.path.isfile(os.path.join(KIT, 'arcadetest.py')):
    sys.exit('Missing the arcade test kit: clone https://github.com/dirtMXflight/arcade-online next to this repo (looked in ' + KIT + ')')
sys.path.insert(0, KIT)
from arcadetest import *   # noqa: E402,F401,F403  (Checks, browser, device, bad_logs, mock_*, SITE, MOCK, CHROME, ARGS, UAs, sizes, layout_js, keys_*)

BUILD = os.path.normpath(os.path.join(HERE, '..', 'build'))


def offline_file():
    """The offline build under test: ARCADE_OFFLINE, or the highest version in ../build."""
    if os.environ.get('ARCADE_OFFLINE'): return os.environ['ARCADE_OFFLINE']
    files = glob.glob(os.path.join(BUILD, 'Dust Devil MX v*.html'))
    if not files: sys.exit('No offline build in ' + BUILD + ': run python3 ../arcade-online/kit/release.py first')
    return max(files, key=lambda f: int(re.search(r'v(\d+)\.html$', f).group(1)))
