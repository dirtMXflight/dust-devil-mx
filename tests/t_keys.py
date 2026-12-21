"""Keyboard play must not change between releases: drive the previous release and the new build with the
same scripted keys and the same seeded Math.random, and compare the rider's position, heading, speed and
the camera every 40 frames, in a race and in free roam on every track.
Usage: python3 t_keys.py OLD.html NEW.html   (release.py passes the previous release's web copy and the new one)"""
import asyncio, json, sys
from playwright.async_api import async_playwright
from common import Checks, keys_run, keys_compare

# frame -> [(code, down)]: throttle, steer both ways, nitro, brake, WASD
SCRIPT = {10: [('ArrowUp', 1)], 90: [('ArrowLeft', 1)], 150: [('ArrowLeft', 0), ('Space', 1)], 230: [('Space', 0), ('ArrowRight', 1)],
          300: [('ArrowRight', 0), ('KeyA', 1)], 360: [('KeyA', 0), ('KeyD', 1)], 420: [('KeyD', 0), ('ArrowDown', 1)], 470: [('ArrowDown', 0), ('ArrowUp', 0), ('KeyW', 1)],
          600: [('KeyS', 1)], 640: [('KeyS', 0)], 760: [('KeyW', 0)]}


def body(mode, ti):
    return f"""showMenu(); selectTrack({ti}); setSpeed('regular'); setMode('{mode}'); startRace();
      const S = {json.dumps(SCRIPT)}, rows = [];
      const key = (code, down) => dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', {{ code, bubbles: true }}));
      const r = v => +(+v).toFixed(3);
      for (let f = 0; f <= 800; f++) {{
        (S[f] || []).forEach(([c, d]) => key(c, d));
        update(1 / 60); draw();
        if (f % 40 === 0) rows.push([f, state, r(player.x), r(player.y), r(player.gy), r(player.h), r(player.speed),
          r(camera.position.x), r(camera.position.y), r(camera.position.z)]);
      }}
      return rows;"""


async def main():
    old, new = sys.argv[1], sys.argv[2]
    ck = Checks()
    async with async_playwright() as p:
        for mode in ['race', 'free']:
            for ti in range(5):
                a, ea = await keys_run(p, old, body(mode, ti))
                b, eb = await keys_run(p, new, body(mode, ti))
                moved = abs(a[-1][2] - a[0][2]) + abs(a[-1][3] - a[0][3]) > 20
                keys_compare(ck, f'{mode} track {ti}', a, b, ea, eb, moved)
    ck.exit('keyboard')

if __name__ == '__main__':
    asyncio.run(main())
