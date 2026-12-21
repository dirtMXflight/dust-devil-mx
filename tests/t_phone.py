"""Phone layout check at the real sizes the game is played at (the claude.ai viewer, Safari,
a Home Screen app and Android), both orientations, in touch mode:
  race (chase view), free roam with power-ups (adds HOP/ITEM) and a UFO race (adds up/down).
Fails on overlapping HUD boxes, anything off screen, or the player's bike covered by the HUD.
Usage: python3 t_phone.py [url]   (default: the offline build in ../build)"""
import asyncio, json, sys, glob, os
from playwright.async_api import async_playwright
from common import Checks, browser, device, BUILD, IPHONE_UA

SIZES = [('iphone_claude_p', 395, 613), ('iphone_safari_p', 393, 660), ('iphone_home_p', 393, 852), ('iphoneSE_p', 375, 553), ('android_p', 412, 780),
         ('iphone_claude_l', 852, 260), ('iphone_safari_l', 852, 340), ('iphone_home_l', 852, 393), ('iphoneSE_l', 667, 300), ('android_l', 780, 380)]
SCENES = [('race', "setMode('race'); selectVehicle(0);"), ('free', "setMode('free'); setKart(true); selectVehicle(0);"), ('ufo', "setMode('race'); selectVehicle(VEHICLES.findIndex(v => v.id === 'ufo'));")]
CHECK = """() => { document.getAnimations().forEach(a => { try { a.finish(); } catch (_) {} });
  const sels = ['.stats.raceonly', '.stats.freeonly', '#mini', '#menuBtn', '#view', '#mute', '#resetBtn', '#fsBtn', '.gauge', '#pw', '.stick', '.tb', '#toast', '#big', '#chHud'];
  const R = [];
  for (const s of sels) document.querySelectorAll(s).forEach(e => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
    if (r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && !e.closest('[hidden]')) R.push({ s: s + (s === '.tb' ? ':' + e.textContent : ''), l: r.left, t: r.top, r: r.right, b: r.bottom }); });
  const hits = [];
  for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) { const a = R[i], b = R[j];
    if (a.s === '#big' || b.s === '#big') continue;   // the countdown number may pass over things; it's gone in a second
    const ox = Math.min(a.r, b.r) - Math.max(a.l, b.l), oy = Math.min(a.b, b.b) - Math.max(a.t, b.t);
    if (ox > 2 && oy > 2) hits.push(a.s + ' x ' + b.s); }
  const off = R.filter(r => r.l < -1 || r.t < -1 || r.r > innerWidth + 1 || r.b > innerHeight + 1).map(r => r.s);
  // where is the player's bike on screen, and is any HUD box on top of it?
  const v = new THREE.Vector3(player.x, player.gy + 8 * player.scale, player.y).project(camera);
  const px = (v.x + 1) / 2 * innerWidth, py = (1 - v.y) / 2 * innerHeight;
  const cover = R.filter(r => r.s !== '#big' && px > r.l - 14 && px < r.r + 14 && py > r.t - 10 && py < r.b + 10).map(r => r.s);
  const onScreen = px > 0 && px < innerWidth && py > 0 && py < innerHeight;
  return { hits: [...new Set(hits)], off, bike: [Math.round(px), Math.round(py)], onScreen, cover,
    free: hudFree.active ? [Math.round(hudFree.top), Math.round(hudFree.bottom)] : null, fov: Math.round(camera.fov), phone: document.body.classList.contains('phone') };
}"""

async def main():
    url = sys.argv[1] if len(sys.argv) > 1 else 'file://' + sorted(glob.glob(os.path.join(BUILD, 'Dust Devil MX v*.html')))[-1]
    ck = Checks()
    async with async_playwright() as p:
        br = await browser(p)
        for name, w, h in SIZES:
            ctx, page, logs = await device(br, url=url, w=w, h=h, mobile=True, ua=IPHONE_UA)
            await page.evaluate("() => { ['online', 'board'].forEach(id => { const e = $(id); if (e) e.hidden = true; }); }")
            tipCount = await page.evaluate("() => (sidewaysTipShown ? 1 : 0)")
            for sname, setup in SCENES:
                await page.evaluate(f"""() => {{ showMenu(); setCtl('touch'); selectTrack(0); {setup} startRace();
                  for (let i = 0; i < 300; i++) update(1/60);
                  toast('Grab coins and ? boxes', 'Coins unlock new powers');
                  if (mode === 'free') {{ power.id = 'star'; power.t = 5; }}
                  for (let i = 0; i < 120; i++) {{ update(1/60); draw(); updateHud(); }} }}""")
                await page.wait_for_timeout(250)
                r = await page.evaluate(CHECK)
                await page.screenshot(path=f'/tmp/ph_{name}_{sname}.png')
                ok = not r['hits'] and not r['off'] and not r['cover'] and r['free'] and r['onScreen'] and r['phone']
                ck(f'{name} {w}x{h} {sname}', ok, json.dumps(r))
            tips = await page.evaluate("() => sidewaysTipShown")
            portrait = h > w
            ck(f'{name} sideways tip only on portrait phones, once', tips == portrait, f'shown={tips}')
            ck(f'{name} no page errors', not [l for l in logs if 'PAGEERROR' in l], logs[:3])
            await ctx.close()
        await br.close()
    return ck.summary('phone')

if __name__ == '__main__':
    sys.exit(0 if asyncio.run(main()) else 1)
