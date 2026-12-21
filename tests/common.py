"""Shared Playwright helpers for the Dust Devil MX tests.

Builds live in ../build (made by tests/run_build.sh). Online tests serve that folder at
http://127.0.0.1:9160/ and talk to tests/mockfb.js on port 9150 (an online-config.js that
points the game at the mock is written next to the web build).

The draw loop is stopped in every test (loopOn = false) and update(1/60) is stepped by hand,
so results don't depend on how fast the test machine renders."""
import json, os, urllib.request
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
BUILD = os.path.normpath(os.path.join(HERE, '..', 'build'))
SITE = 'http://127.0.0.1:9160/index.html'
MOCK = 'http://127.0.0.1:9150'
CHROME = '/usr/bin/google-chrome'
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
        '--autoplay-policy=no-user-gesture-required', '--no-first-run', '--disable-background-networking', '--disable-sync',
        '--disable-component-update']
IPAD_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'


class Checks:
    """Collects PASS/FAIL lines; .fails lists the names that failed."""
    def __init__(self):
        self.fails, self.passes = [], 0

    def __call__(self, name, cond, extra=''):
        print(('PASS ' if cond else 'FAIL ') + name, ('' if cond else str(extra))[:600])
        if cond: self.passes += 1
        else: self.fails.append(name)

    def summary(self, label):
        print(f'\n{label}: {self.passes} passed, {len(self.fails)} failed', self.fails if self.fails else '')
        return not self.fails


def mock_dump(): return json.load(urllib.request.urlopen(MOCK + '/__dump'))
def mock_stats(): return json.load(urllib.request.urlopen(MOCK + '/__stats'))
def mock_reset(): urllib.request.urlopen(MOCK + '/__reset')


async def browser(p):
    return await p.chromium.launch(executable_path=CHROME, headless=True, args=ARGS)


async def device(br, url=SITE, w=1280, h=800, mobile=False, ua=None, offline_file=False):
    """Open the game in a fresh browser profile. Every request other than the local test
    servers (or file:// for the offline build) is blocked and logged as BLOCKED."""
    opts = dict(viewport={'width': w, 'height': h})
    if mobile: opts.update(is_mobile=True, has_touch=True, device_scale_factor=2)
    if ua: opts['user_agent'] = ua
    ctx = await br.new_context(**opts)
    page = await ctx.new_page()
    logs = []
    async def route(r):
        u = r.request.url
        if u.startswith('http://127.0.0.1:91') or u.startswith('file://') or u.startswith('data:'): await r.continue_()
        else: logs.append('BLOCKED ' + u); await r.abort()
    await page.route('**/*', route)
    page.on('console', lambda m: logs.append(m.type + ': ' + m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: logs.append('PAGEERROR: ' + str(e)))
    await page.goto(url)
    await page.wait_for_timeout(1500)
    await page.evaluate("() => { loopOn = false; }")
    return ctx, page, logs


def bad_logs(logs):
    return [l for l in logs if 'PAGEERROR' in l or 'BLOCKED' in l]
