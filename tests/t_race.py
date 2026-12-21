"""Race test: every track x every speed, the player on autopilot, vehicles rotating through all six.
Every racer must finish, every number must stay finite (no NaN), the finishing order must match
the times, and there must be no script errors.
Also: python3 t_race.py --times   measures the autopilot's best time for every track x speed x
vehicle and writes them to ../build/autopilot_times.json (used to set the minimum believable
times in the database rules)."""
import asyncio, json, sys, glob, os
from playwright.async_api import async_playwright
from common import Checks, browser, device, BUILD

RUN = """async ([ti, sp, vi]) => {
  showMenu(); selectTrack(ti); setMode('race'); setSpeed(sp); selectVehicle(vi); startRace();
  for (let i = 0; i < 120; i++) update(1/30);
  player.ai = true;
  let i = 0; for (; i < 30 * 1200 && bikes.some(b => !b.fin); i++) update(1/30);
  for (let j = 0; j < 120 && state !== 'results'; j++) update(1/30);
  const nums = []; for (const b of bikes) for (const k of ['x', 'y', 'gy', 'h', 'vx', 'vy', 'speed', 'ft']) nums.push(b[k]);
  const rk = ranking(), ordered = rk.every((b, k) => k === 0 || !b.fin || !rk[k - 1].fin || rk[k - 1].ft <= b.ft);
  return { track: TRACKS[ti].id, sp, veh: VEHICLES[vi].id, allFin: bikes.every(b => b.fin), laps: bikes.every(b => b.laps === LAPS),
    results: state === 'results', nan: nums.filter(v => !Number.isFinite(v)).length, ordered,
    ft: player.ft, best: Math.min(...bikes.filter(b => b.fin).map(b => b.ft)), lap: player.bestLap };
}"""

async def main():
    url = 'file://' + sorted(glob.glob(os.path.join(BUILD, 'Dust Devil MX v*.html')))[-1]
    times = '--times' in sys.argv
    ck = Checks(); out = []
    async with async_playwright() as p:
        br = await browser(p)
        ctx, page, logs = await device(br, url=url)
        for ti in range(5):
            for si, sp in enumerate(['regular', 'fast', 'mega']):
                vehs = range(6) if times else [(ti * 3 + si) % 6]
                for vi in vehs:
                    r = await page.evaluate(RUN, [ti, sp, vi]); out.append(r)
                    ok = r['allFin'] and r['laps'] and r['results'] and r['nan'] == 0 and r['ordered']
                    ck(f"{r['track']} {sp} {r['veh']}", ok, json.dumps(r))
                    print('     player %.1fs  fastest racer %.1fs  best lap %.1fs' % (r['ft'], r['best'], r['lap'] or 0), flush=True)
        ck('no script errors', not [l for l in logs if 'PAGEERROR' in l], logs[:5])
        await br.close()
    if times: json.dump(out, open(os.path.join(BUILD, 'autopilot_times.json'), 'w'), indent=1)
    return ck.summary('race')

if __name__ == '__main__':
    sys.exit(0 if asyncio.run(main()) else 1)
