"""Phone layout check at the real sizes the game is played at (the claude.ai viewer, Safari,
a Home Screen app and Android), both orientations, in touch mode:
  race (chase view), free roam with power-ups (adds HOP/ITEM) and a UFO race (adds up/down).
Fails on overlapping HUD boxes, anything off screen, or the player's bike covered by the HUD.
Usage: python3 t_phone.py [url]   (default: the offline build in ../build)"""
import asyncio, json, sys, glob, os
from playwright.async_api import async_playwright
from common import Checks, browser, device, BUILD, IPHONE_UA, PHONE_SIZES, layout_js, offline_file

SIZES = PHONE_SIZES   # the shared list in arcade-online/kit/arcadetest.py
SCENES = [('race', "setMode('race'); selectVehicle(0);"), ('free', "setMode('free'); setKart(true); selectVehicle(0);"), ('ufo', "setMode('race'); selectVehicle(VEHICLES.findIndex(v => v.id === 'ufo'));")]
# shared overlap / off-screen / vehicle-covered check (kit/arcadetest.py); the countdown number (#big) may pass over things
CHECK = layout_js(['.stats.raceonly', '.stats.freeonly', '#mini', '#menuBtn', '#view', '#mute', '#resetBtn', '#fsBtn', '.gauge', '#pw', '.stick', '.tb', '#toast', '#big', '#chHud'],
                  pad=2, skip=['#big'], vehicle='new THREE.Vector3(player.x, player.gy + 8 * player.scale, player.y)', vehicle_pad=(14, 10),
                  extra="free: hudFree.active ? [Math.round(hudFree.top), Math.round(hudFree.bottom)] : null, fov: Math.round(camera.fov), phone: document.body.classList.contains('phone')")

async def main():
    url = sys.argv[1] if len(sys.argv) > 1 else 'file://' + offline_file()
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
