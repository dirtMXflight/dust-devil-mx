"""Levels mode test (v15): the level map, unlocking, every level ridden on autopilot, the pickups,
stars and saving, and that leaving a level puts Race mode back exactly as it was.

For every level the player rides twice on autopilot: once at a pace that should win it (plain autopilot
for the Rookie Cup, a faster one for the Pro and Champion Cups, so each goal is possible but gets harder),
and once at normal pace steering for each big gold coin as it comes up. That ride must pick up all three,
so none sits somewhere a rider can't reach.
Usage: python3 t_levels.py   (uses the offline build in ../build)"""
import asyncio, json, sys
from playwright.async_api import async_playwright
from common import Checks, browser, device, bad_logs, offline_file

# the autopilot's pace per cup: 0.85 is its normal pace (rivals vary from 0.9 to 1 times each level's skill)
PACE = [0.85, 1.0, 1.1]

RIDE = """async ([li, aim, pace]) => {
  showMenu(); setMode('levels');
  R().lv = {}; for (const L of LEVELS) R().lv[L.id] = { s: [1, 0, 0], best: 0, plays: 1 };   // open every level
  let posted = 0; const hr = hooks.results; hooks.results = () => { posted++; };
  startLevel(li);
  const _rubber = rubber; rubber = b => b.ai && b.id !== 0 ? _rubber(b) : pace;
  for (let i = 0; i < 120; i++) update(1/30);
  player.ai = true; player.lane = 0;
  // aim: steer the player's autopilot for the next big gold coin within 80 track points (no weaving)
  const _bot = botInput;
  if (aim) botInput = (b, t) => {
    if (b === player) {
      b.lane = 0; b.phase = -t * 0.35;
      for (const c of coins) {
        if (!c.gold || !c.alive) continue;
        const k = nearest(c.x, c.y, 0, true).i, ahead = mod(k - b.idx);
        if (ahead < 80) { b.lane = (c.x - center[k].x) * nor[k].x + (c.y - center[k].y) * nor[k].y; break; }
      }
    }
    return _bot(b, t);
  };
  let i = 0; for (; i < 30 * 1500 && !player.fin; i++) update(1/30);
  for (let j = 0; j < 120 && state !== 'results'; j++) update(1/30);
  rubber = _rubber; hooks.results = hr; botInput = _bot;
  const nums = []; for (const b of bikes) for (const k of ['x', 'y', 'gy', 'h', 'speed']) nums.push(b[k]);
  const rec = R().lv[LEVELS[li].id];
  return { id: LEVELS[li].id, state, results: !$('results').hidden, riders: bikes.length, want: LEVELS[li].riders, laps: player.laps, LAPS,
    nan: nums.filter(v => !Number.isFinite(v)).length, met: !!rec.s[0], stars: rec.s, score: lv.score, best: rec.best,
    gold: coins.filter(c => c.gold).map(c => c.alive ? 0 : 1), coins: lv.coins, title: $('rtitle').textContent,
    next: !$('lvNext').hidden, posted, onlineHidden: $('rOnline').hidden && $('chBtn').hidden };
}"""


async def main():
    ck = Checks()
    async with async_playwright() as p:
        br = await browser(p)
        ctx, page, logs = await device(br, url='file://' + offline_file())

        # ---- the level map and unlocking ----
        r = await page.evaluate("""() => {
          showMenu(); const t0 = trackIdx, v0 = vehIdx, laps0 = LAPS;
          R().lv = {};
          setMode('levels'); const startTxt = $('start').textContent;
          $('start').click();
          const tiles = [...document.querySelectorAll('.lvt')];
          const out = { startTxt, mapOpen: !$('levels').hidden, menuHidden: $('menu').hidden, tiles: tiles.length,
            open: tiles.filter(b => !b.disabled).length, levels: LEVELS.length, newTracks: LEVEL_TRACKS.map(t => t.id),
            inMenuList: document.querySelectorAll('.trk').length === TRACKS.length && TRACKS.every(t => !t.levelOnly) };
          startLevel(3);   // locked: nothing happens
          out.lockedStays = LV === null && !$('levels').hidden;
          closeLevelMap(); out.closed = $('levels').hidden && !$('menu').hidden;
          R().lv['1'] = { s: [1, 0, 0], best: 10, plays: 1 }; openLevelMap();
          out.openAfter1 = [...document.querySelectorAll('.lvt')].filter(b => !b.disabled).length;
          // a level on another track, with the UFO picked: it rides the dirt bike, then the menu gets both back
          selectVehicle(4); closeLevelMap(); startLevel(0);
          out.lvTrack = ALL_TRACKS[trackIdx].id; out.lvVeh = player.veh.id; out.lvBody = document.body.dataset.level;
          out.lvSpeedRegular = SPD() === SPEEDS.regular;
          showMenu();
          out.back = { LV, track: trackIdx === t0, veh: vehIdx === 4, laps: LAPS === laps0, body: document.body.dataset.level, hud: $('lvHud').hidden, riders: bikes.length };
          selectVehicle(v0);
          return out;
        }""")
        ck('Levels card: Start says Pick a level and opens the level map in place of the menu', r['startTxt'] == 'Pick a level' and r['mapOpen'] and r['menuHidden'], r)
        ck('level map shows all 12 levels, only level 1 open at first', r['tiles'] == 12 == r['levels'] and r['open'] == 1, r)
        ck('a locked level does not start', r['lockedStays'], r)
        ck('Back to menu closes the map', r['closed'], r)
        ck('beating level 1 opens level 2', r['openAfter1'] == 2, r)
        ck('the two new level tracks stay out of the Race menu and online map lists', r['newTracks'] == ['oval', 'hollow'] and r['inMenuList'], r)
        ck('a level loads its own track, at its own speed, and swaps the UFO for the dirt bike', r['lvTrack'] == 'oval' and r['lvVeh'] == 'bike' and r['lvBody'] == '1' and r['lvSpeedRegular'], r)
        ck('leaving a level puts back the menu track, vehicle, laps and 6 riders', r['back'] == {'LV': None, 'track': True, 'veh': True, 'laps': True, 'body': '', 'hud': True, 'riders': 6}, r)

        # ---- every level, three rides each ----
        for li in range(12):
            cup = li // 4
            rides = []
            for aim, pace in [(False, PACE[cup]), (True, 0.85)]:
                rides.append(await page.evaluate(RIDE, [li, aim, pace]))
            a = rides[0]
            sane = all(x['results'] and x['state'] == 'results' and x['nan'] == 0 and x['riders'] == x['want'] and x['laps'] == x['LAPS'] for x in rides)
            ck(f"level {a['id']}: both rides finish with a results screen ({a['riders']} riders, {a['LAPS']} laps)", sane, rides)
            ck(f"level {a['id']}: the goal can be done (autopilot at pace {PACE[cup]}: {a['title']})", a['met'] and a['stars'][0] == 1 and (a['next'] or li == 11), a)
            gold = rides[1]['gold']
            ck(f"level {a['id']}: every big gold coin can be reached, steering for it ({gold})", gold == [1, 1, 1], rides[1])
            ck(f"level {a['id']}: score counts coins and saves the best score", a['met'] and a['score'] > 1000 and a['coins'] > 0 and a['best'] == a['score'], a)
            ck(f"level {a['id']}: nothing posts online, and the online result lines stay hidden", all(x['posted'] == 0 and x['onlineHidden'] for x in rides), rides)

        # ---- a normal race after all that is a normal race ----
        r = await page.evaluate("""() => {
          showMenu(); setMode('race'); selectTrack(0); setSpeed('regular'); startRace();
          return { riders: bikes.length, laps: LAPS, lv: LV, coins: coins.length, startTxt: (showMenu(), $('start').textContent), level: document.body.dataset.level };
        }""")
        ck('a normal race afterwards: 6 riders, 3 laps, no level coins', r == {'riders': 6, 'laps': 3, 'lv': None, 'coins': 0, 'startTxt': 'Start race', 'level': ''}, r)
        ck('no script errors', not bad_logs(logs), bad_logs(logs)[:5])
        await br.close()
    ck.exit('levels')

if __name__ == '__main__':
    asyncio.run(main())
