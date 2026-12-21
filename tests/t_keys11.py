"""Keyboard play must match v10 exactly: drive the v10 and v11 offline builds with the same scripted keys
and the same seeded Math.random, and compare the rider's position, heading and the camera every 40 frames,
in race and free roam on every track.
Usage: python3 t_keys11.py [OLD NEW]   (offline builds in ../build, default v10 v11)"""
import asyncio, json, os, sys
from playwright.async_api import async_playwright
from common import BUILD, CHROME, ARGS

OLD, NEW = (sys.argv[1:3] if len(sys.argv) > 2 else ('v10', 'v11'))
BUILDS = {v: os.path.join(BUILD, f'Dust Devil MX {v}.html') for v in (OLD, NEW)}
SEED = """(() => { let s = 1234567; Math.random = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; })()"""
# frame -> [(code, down)]: throttle, steer both ways, nitro, brake, WASD
SCRIPT = {10: [('ArrowUp', 1)], 90: [('ArrowLeft', 1)], 150: [('ArrowLeft', 0), ('Space', 1)], 230: [('Space', 0), ('ArrowRight', 1)],
          300: [('ArrowRight', 0), ('KeyA', 1)], 360: [('KeyA', 0), ('KeyD', 1)], 420: [('KeyD', 0), ('ArrowDown', 1)], 470: [('ArrowDown', 0), ('ArrowUp', 0), ('KeyW', 1)],
          600: [('KeyS', 1)], 640: [('KeyS', 0)], 760: [('KeyW', 0)]}

async def drive(pw, path, mode, ti):
    # A fresh browser per run: after 800 hand-stepped frames, a second page load in the same
    # software-GL browser can stall, so no run shares a browser with another.
    br = await pw.chromium.launch(executable_path=CHROME, headless=True, args=ARGS)
    ctx = await br.new_context(viewport={'width': 1280, 'height': 800})
    page = await ctx.new_page(); errs = []
    page.on('pageerror', lambda e: errs.append(str(e)))
    await page.add_init_script(SEED)
    # No live frames at all: the menu keeps bots moving, and how many frames ran before the test
    # took over varied run to run, which nudged race starts. The test steps every frame itself.
    await page.add_init_script("window.requestAnimationFrame = () => 0;")
    await page.goto('file://' + path); await page.wait_for_timeout(1500)
    out = await page.evaluate(f"""() => {{
      loopOn = false;
      // re-seed here: the live loop ran for a variable number of frames during the load wait
      {SEED};
      showMenu(); selectTrack({ti}); setSpeed('regular'); setMode('{mode}'); startRace();
      const S = {json.dumps(SCRIPT)}, rows = [];
      const key = (code, down) => dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', {{ code, bubbles: true }}));
      const r = v => +(+v).toFixed(3);
      for (let f = 0; f <= 800; f++) {{
        (S[f] || []).forEach(([c, d]) => key(c, d));
        update(1 / 60); draw();
        if (f % 40 === 0) rows.push([f, state, r(player.x), r(player.y), r(player.gy), r(player.h), r(player.speed),
          r(camera.position.x), r(camera.position.y), r(camera.position.z)]);
      }}
      return rows; }}""")
    await br.close()
    return out, errs

async def main():
    async with async_playwright() as p:
        ok = True
        for mode in (sys.argv[3:4] or ['race', 'free']):
            for ti in range(5):
                a, ea = await drive(p, BUILDS[OLD], mode, ti)
                b, eb = await drive(p, BUILDS[NEW], mode, ti)
                same = a == b
                moved = abs(a[-1][2] - a[0][2]) + abs(a[-1][3] - a[0][3]) > 20
                good = same and moved and not ea and not eb
                print(('PASS ' if good else 'FAIL ') + f'{mode} track {ti}: {len(a)} samples identical={same} moved={moved} errors={ea + eb}')
                if not same:
                    for x, y in zip(a, b):
                        if x != y: print('  first difference', OLD, x, NEW, y); break
                ok = ok and good
        print('\nKEYBOARD', 'PASS' if ok else 'FAIL')
        sys.exit(0 if ok else 1)
asyncio.run(main())
