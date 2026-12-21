"""Tablet check: iPad (which reports itself as a Mac), iPad mini, iPad Pro, Galaxy and Fire tablets,
both orientations. Touch mode turns on by itself, no phone layout and no "turn sideways" tip,
no horizontal scroll, and the race HUD and touch controls don't overlap or run off screen."""
import asyncio, json, sys, glob, os
from playwright.async_api import async_playwright
from common import Checks, browser, device, BUILD, IPAD_UA

ANDROID_TAB = 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36'
DEV = [('ipad10_p', 820, 1180, IPAD_UA), ('ipad10_l', 1180, 820, IPAD_UA), ('ipadmini_p', 744, 1133, IPAD_UA), ('ipadpro13_l', 1366, 1024, IPAD_UA),
       ('galaxytab_p', 800, 1280, ANDROID_TAB), ('firetab_l', 1280, 800, ANDROID_TAB)]
HUD = """() => { const els = ['.stats.raceonly', '.stats.freeonly', '#mini', '.sbtns .btn', '.gauge', '.stick', '.tb', '#pw'];
  const rects = []; for (const s of els) document.querySelectorAll(s).forEach(e => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
    if (r.width && cs.visibility !== 'hidden' && cs.display !== 'none' && !e.closest('[hidden]')) rects.push([s + (s === '.tb' ? ':' + e.textContent : ''), r.left, r.top, r.right, r.bottom]); });
  const hits = []; for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) { const a = rects[i], b = rects[j];
    const ox = Math.min(a[3], b[3]) - Math.max(a[1], b[1]), oy = Math.min(a[4], b[4]) - Math.max(a[2], b[2]);
    if (ox > 3 && oy > 3) hits.push(a[0] + ' x ' + b[0]); }
  const off = rects.filter(r => r[1] < -2 || r[2] < -2 || r[3] > innerWidth + 2 || r[4] > innerHeight + 2).map(r => r[0]);
  return { hits: [...new Set(hits)], off, phone: document.body.classList.contains('phone'), tip: sidewaysTipShown, hscroll: document.documentElement.scrollWidth > innerWidth + 1 }; }"""

async def main():
    url = sys.argv[1] if len(sys.argv) > 1 else 'file://' + sorted(glob.glob(os.path.join(BUILD, 'Dust Devil MX v*.html')))[-1]
    ck = Checks()
    async with async_playwright() as p:
        br = await browser(p)
        for name, w, h, ua in DEV:
            ctx, page, logs = await device(br, url=url, w=w, h=h, mobile=True, ua=ua)
            await page.evaluate("() => { ['online', 'board'].forEach(id => { const e = $(id); if (e) e.hidden = true; }); }")
            ck(f'{name} touch mode on by itself', await page.evaluate("() => save.ctl") == 'touch')
            await page.screenshot(path=f'/tmp/tab_{name}_menu.png')
            for scene in ["setMode('race'); selectVehicle(0);", "setMode('free'); setKart(true); selectVehicle(VEHICLES.findIndex(v => v.id === 'ufo'));"]:
                await page.evaluate(f"() => {{ showMenu(); selectTrack(0); {scene} startRace(); for (let i = 0; i < 300; i++) update(1/60); for (let i = 0; i < 30; i++) {{ update(1/60); draw(); updateHud(); }} }}")
                r = await page.evaluate(HUD)
                ck(f'{name} {w}x{h} ' + ('race' if 'race' in scene else 'free UFO'), not r['hits'] and not r['off'] and not r['phone'] and not r['tip'] and not r['hscroll'], json.dumps(r))
            await page.screenshot(path=f'/tmp/tab_{name}_race.png')
            ck(f'{name} no page errors', not [l for l in logs if 'PAGEERROR' in l], logs[:3])
            await ctx.close()
        await br.close()
    return ck.summary('tablet')

if __name__ == '__main__':
    sys.exit(0 if asyncio.run(main()) else 1)
