"""Tablet check: iPad (which reports itself as a Mac), iPad mini, iPad Pro, Galaxy and Fire tablets,
both orientations. Touch mode turns on by itself, no phone layout and no "turn sideways" tip,
no horizontal scroll, and the race HUD and touch controls don't overlap or run off screen."""
import asyncio, json, sys, glob, os
from playwright.async_api import async_playwright
from common import Checks, browser, device, BUILD, TABLETS, layout_js, offline_file

DEV = TABLETS   # the shared list in arcade-online/kit/arcadetest.py
HUD = layout_js(['.stats.raceonly', '.stats.freeonly', '#mini', '.sbtns .btn', '.gauge', '.stick', '.tb', '#pw'], pad=3, off_tol=2,
                extra="phone: document.body.classList.contains('phone'), tip: sidewaysTipShown")

async def main():
    url = sys.argv[1] if len(sys.argv) > 1 else 'file://' + offline_file()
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
