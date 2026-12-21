"""Offline build checks:
- The offline file makes no network requests at all (every request other than file:// is
  blocked and logged), online features stay off, and a race still plays to the results.
- Keyboard play is unchanged from v8: the same key presses from the same start give the same
  path and the same camera, in free roam and in the opening seconds of a race."""
import asyncio, glob, json, os, sys
from playwright.async_api import async_playwright
from common import Checks, browser, device, BUILD

V8 = '/home/claude/scratch/versions/Dust Devil MX v8.html'
DRIVE = """async ([mode]) => {
  const out = [];
  showMenu(); setCtl('kb'); selectTrack(1); setMode(mode); cam.fov = 66;   /* v8 has no loopOn switch, so its menu loop kept easing the view before this; start both alike */ if (typeof setKart === 'function') setKart(false); setSpeed('regular'); selectVehicle(0); startRace();
  const keys = [['gas', 0, 400], ['right', 60, 140], ['left', 200, 300], ['nitro', 250, 320], ['brake', 380, 420]];
  for (let f = 0; f < 480; f++) {
    for (const [k, a, b] of keys) K[k] = f >= a && f < b;
    update(1/60);
    if (f % 40 === 0) out.push([player.x, player.y, player.gy, player.h, camera.position.x, camera.position.y, camera.position.z, camera.fov, camera.aspect].map(v => Math.round(v * 1000) / 1000));
  }
  for (const k in K) K[k] = false;
  return out; }"""

async def main():
    url = 'file://' + sorted(glob.glob(os.path.join(BUILD, 'Dust Devil MX v*.html')))[-1]
    ck = Checks()
    async with async_playwright() as p:
        br = await browser(p)
        ctx, page, logs = await device(br, url=url)
        info = await page.evaluate("() => ({ en: olEnabled(), picker: !$('online').hidden, status: $('olStatus').textContent, onlineRow: $('lbBtn').offsetParent === null ? 'none' : 'shown' })")
        ck('offline: online features off, no name picker', not info['en'] and not info['picker'], info)
        ck('offline: the menu says leaderboards are on the web version', 'web version' in info['status'], info)
        ck('offline: leaderboard buttons hidden', info['onlineRow'] == 'none', info)
        r = await page.evaluate("""() => { showMenu(); selectTrack(2); setMode('race'); setSpeed('mega'); startRace();
          for (let i = 0; i < 30 * 200 && state !== 'results'; i++) { if (state === 'race') player.ai = true; update(1/30); } return { state, online: $('rOnline').hidden, ch: !$('chBtn').hidden }; }""")
        ck('offline: a race plays to the results', r['state'] == 'results', r)
        await page.click('#chBtn'); await page.wait_for_timeout(500)
        txt = await page.input_value('#shText')
        ck('offline: Challenge a friend shares the time with the web address', 'dirtmxflight.github.io/dust-devil-mx/#ch=' in txt and '~-' not in txt[:0], txt)
        ck('offline: no network requests at all', not [l for l in logs if 'BLOCKED' in l], [l for l in logs if 'BLOCKED' in l][:5])
        ck('offline: no script errors', not [l for l in logs if 'PAGEERROR' in l], logs[:3])
        await ctx.close()
        if os.path.exists(V8):
            paths = {}
            for name, u in [('v8', 'file://' + V8), ('v9', url)]:
                ctx, page, logs = await device(br, url=u)
                await page.evaluate("() => { Math.random = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })(); }")
                paths[name] = {m: await page.evaluate(DRIVE, [m]) for m in ['free', 'race']}
                await ctx.close()
            for m in ['free', 'race']:
                a, b = paths['v8'][m], paths['v9'][m]
                diff = max(abs(x - y) for ra, rb in zip(a, b) for x, y in zip(ra, rb))
                worst = max(((abs(x - y), i, j) for i, (ra, rb) in enumerate(zip(a, b)) for j, (x, y) in enumerate(zip(ra, rb))), default=(0, 0, 0))
                fields = ['x', 'y', 'gy', 'h', 'camX', 'camY', 'camZ', 'fov', 'aspect']
                ck(f'keyboard {m}: same path and camera as v8', diff < 0.01, f'max difference {diff} in {fields[worst[2]]} at sample {worst[1]}: v8 {a[worst[1]]} v9 {b[worst[1]]}')
        else: print('(v8 build not found; keyboard comparison skipped)')
        await br.close()
    return ck.summary('offline')

if __name__ == '__main__':
    sys.exit(0 if asyncio.run(main()) else 1)
