"""v10 builds Dust Devil MX's online layer from arcade-online (online_core.js 1.1) instead of its own
copy (1.0). This proves nothing changed for players. Modeled on Sky Spangled's tests/t_upgrade16.py.

  1. Upgrade: a device that played v9 (two sibling riders, a special board, local records, a time
     still waiting in the offline queue, a challenge link) opens v10. Same riders, same current rider,
     same boards, records kept, the queued time posts, and no name picker.
  2. Old challenge link: a link (with a ghost) made in v9 loads its ghost in v10.
  3. Screens: every online screen, the status line, every tip, the leaderboard, the privacy notice and
     the moderator page, captured in v9 and v10 with the same state, on desktop and phone. Text must
     match (codes, names and the version number normalized), and the overlay card screenshots must
     differ in under 1% of pixels (recovery codes masked).
v9 and v10 are served from the same address (/v9.html and /index.html), as an upgrade would see them.
Needs servers.sh running and build/v9.html (the v9 web build: git show <v9 commit>:index.html)."""
import asyncio, io, json, re, sys
from playwright.async_api import async_playwright
from PIL import Image, ImageChops
from common import Checks, browser, device, bad_logs, mock_dump, mock_reset
from t_online import race, rows

OLD = 'http://127.0.0.1:9160/v9.html'
NEW = 'http://127.0.0.1:9160/index.html'
FAM = 'Upgrade Test Board 2026'
ck = Checks()

async def claim(page, a, n, num):
    await page.evaluate(f"() => {{ pick.t = ''; pick.a = '{a}'; pick.n = '{n}'; pick.num = '{num}'; renderOnline(); }}")
    await page.click('#olClaim'); await page.wait_for_timeout(900)

async def main():
    async with async_playwright() as p:
        br = await browser(p)
        mock_reset()
        mctx, mod, _ = await device(br, url=NEW + '#admin')
        await mod.fill('#admEmail', 'mod@test.local'); await mod.fill('#admPass', 'modpass123'); await mod.click('#admSign'); await mod.wait_for_timeout(400)
        await mod.fill('#admFam', FAM); await mod.click('#admUse'); await mod.wait_for_timeout(300)
        await mod.fill('#admName', 'Upgrade Board'); await mod.click('#admCreate'); await mod.wait_for_timeout(400)

        # ---------- 1. a device that played v9 ----------
        ctx, page, logs = await device(br, url=OLD)
        ck('the old build really is v9', await page.evaluate("() => GAME_VERSION") == 'v9')
        await claim(page, 'Brave', 'Moose', '21'); await page.click('#olDone'); await page.wait_for_timeout(300)
        await page.click('#olJoinB'); await page.fill('#olFam', FAM); await page.click('#olJoin'); await page.wait_for_timeout(700)
        await page.evaluate("() => showOnline('add')"); await claim(page, 'Zippy', 'Otter', '22'); await page.click('#olDone'); await page.wait_for_timeout(300)
        await page.evaluate("() => { $('online').hidden = true; }")
        await race(page, track='arena', sp='mega', veh=5)                 # Zippy Otter 22 has a real time, a ghost and records
        await page.click('#chBtn'); await page.wait_for_timeout(1500)
        old_link = (await page.input_value('#shText')).split(' ')[-1]
        await page.click('#shClose'); await page.click('#change')
        await page.select_option('#riderSel', 'Brave Moose 21'); await page.wait_for_timeout(200)
        # a time set while offline, still waiting in the queue (as v9 would leave it), and a marker in the local records
        await page.evaluate("() => { ol.queue.push({ pid: 'brave-moose-21', coll: 'dd_gulch_fast_touch', t: 99000, pl: 'quad', d: today() }); olWrite(); save.riders['Brave Moose 21'].bank = 321; writeSave(); }")
        before = await page.evaluate("""() => ({ pilots: ol.pilots.map(p => [p.id, p.name, p.gid, p.boards.map(b => b.id).join()]), cur: save.cur, uid: ol.auth.uid,
                                              riders: Object.keys(save.riders).sort(), recs: JSON.stringify(save.riders['Zippy Otter 22']), bank: save.riders['Brave Moose 21'].bank, q: ol.queue.length })""")
        ck('v9 setup: 2 riders, 1 special board, a queued time', len(before['pilots']) == 2 and before['pilots'][0][3] and before['q'] == 1, before)
        await page.goto(NEW); await page.wait_for_timeout(1500)
        await page.evaluate("() => { loopOn = false; }")
        for _ in range(40):   # the start-up sign-in, rider check and queue flush run in the background
            if await page.evaluate("() => OL.status === 'ready' && ol.queue.length === 0"): break
            await page.wait_for_timeout(250)
        after = await page.evaluate("""() => ({ pilots: ol.pilots.map(p => [p.id, p.name, p.gid, p.boards.map(b => b.id).join()]), cur: save.cur, uid: ol.auth.uid,
                                             riders: Object.keys(save.riders).sort(), recs: JSON.stringify(save.riders['Zippy Otter 22']), bank: save.riders['Brave Moose 21'].bank, q: ol.queue.length,
                                             picker: !$('online').hidden, v: GAME_VERSION, opts: [...$('riderSel').options].map(o => o.value) })""")
        ck('v10 opens with no name picker', not after['picker'] and after['v'] == 'v10', after)
        ck('same riders, ids, generations and boards', after['pilots'] == before['pilots'], (before['pilots'], after['pilots']))
        ck('same current rider and device sign-in', after['cur'] == before['cur'] and after['uid'] == before['uid'])
        ck('local records kept for every rider', after['riders'] == before['riders'] and after['recs'] == before['recs'] and after['bank'] == 321)
        ck('rider list in the menu unchanged', after['opts'] == ['Brave Moose 21', 'Zippy Otter 22'], after['opts'])
        d = mock_dump()
        ck('the queued v9 time posted from v10', after['q'] == 0 and 'boards/everyone/dd_gulch_fast_touch/brave-moose-21' in d, after['q'])
        fam_id = await page.evaluate(f"() => boardIdOf({json.dumps(FAM)})")
        ck('the queued time also reached the special board', f'boards/{fam_id}/dd_gulch_fast_touch/brave-moose-21' in d)
        await race(page, track='gulch', sp='mega', veh=2)
        ck('v10 posts a new time for the upgraded rider', 'Brave Moose 21|buggy' in await rows(page, 'everyone', 'keys', 'gulch', 'mega'))
        ck('no page errors during the upgrade', not bad_logs(logs), bad_logs(logs)[:5])
        await ctx.close()

        # ---------- 2. an old (v9) challenge link opened in v10 ----------
        ck('v9 made a challenge link with an id', bool(re.search(r'#ch=[A-Za-z0-9]{20}~arena~mega~car~', old_link or '')), old_link)
        link10 = re.sub(r'^https?://[^#]*', NEW, old_link)
        ctx, page, logs = await device(br, url=link10)
        await page.wait_for_timeout(1500)
        await claim(page, 'Lucky', 'Penguin', '23'); await page.click('#olDone'); await page.wait_for_timeout(300)
        await page.evaluate("() => { $('online').hidden = true; }")
        r = await page.evaluate("() => ({ ch: OL.ch && { trk: OL.ch.trk, sp: OL.ch.sp, pl: OL.ch.pl, name: OL.ch.name, ghost: !!OL.ch.ghost, n: OL.ch.ghost ? OL.ch.ghost.length : 0 }, banner: $('chBanner').innerText })")
        ck('old link: challenge loaded with its ghost', r['ch'] and r['ch']['ghost'] and r['ch']['name'] == 'Zippy Otter 22' and r['ch']['n'] % 6 == 0 and r['ch']['pl'] == 'car', r)
        ck('old link: banner shows the challenger and the ghost', 'Zippy Otter 22' in r['banner'] and 'ghost' in r['banner'].lower(), r['banner'])
        await page.click('#chGo'); await page.wait_for_timeout(300)
        await page.evaluate("() => { loopOn = false; for (let i = 0; i < 90 + 240; i++) update(1/30); draw(); }")
        ck('old link: the ghost rides in the race', await page.evaluate("() => !!(ghost.mesh && ghost.mesh.visible)"))
        ck('no page errors with the old link', not bad_logs(logs), bad_logs(logs)[:5])
        await ctx.close()

        # ---------- 3. every online screen, v9 against v10 ----------
        NORM = [(r'\b[A-Z]{3,6}(-[A-Z]{3,6}){3}-\d{2}\b', 'CODE'), (r'\b[A-HJ-NP-Z2-9]{6}\b', 'PAIR'),
                (r'Dust Devil MX v(9|10)\b', 'Dust Devil MX vNN'), (r'\bv(9|10)\b', 'vNN')]
        def norm(s):
            for a, b in NORM: s = re.sub(a, b, s)
            return re.sub(r'[ \t]+', ' ', s).strip()
        async def capture(url, who, size):
            ctx = await br.new_context(viewport=size, device_scale_factor=1)
            pg = await ctx.new_page()
            await pg.goto(url); await pg.wait_for_timeout(2000); await pg.evaluate("() => { loopOn = false; }")
            shots, texts = {}, {}
            async def grab(key):
                await pg.wait_for_timeout(250)
                texts[key] = norm(await pg.evaluate("() => ($('olTitle') ? $('olTitle').innerText + '\\n' : '') + $('olBody').innerText"))
                texts[key + ' tips'] = norm('\n'.join(await pg.evaluate("() => [...$('olBody').querySelectorAll('[data-tip]')].map(e => e.textContent.trim() + ' = ' + e.getAttribute('data-tip'))")))
                # codes are random and each build claims its own name (names are unique): show the same text in both,
                # and hide any hover tip so the mouse resting on a button after a click doesn't land in the picture
                await pg.evaluate("""() => { document.querySelectorAll('#olBody .olcode').forEach(e => { e.textContent = 'TIGER-MAPLE-ROCKET-OCEAN-42'; });
                  const w = document.createTreeWalker($('olBody'), NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) n.nodeValue = n.nodeValue.replace(/Rusty Banjo \\d\\d/gi, m => m.slice(0, -2) + '40');
                  tipHide(); }""")
                await pg.mouse.move(1, 1)
                card = pg.locator('#online .card')
                if await card.count(): shots[key] = await card.screenshot()
            # a fixed name in the picker so both versions show the same thing
            await pg.evaluate("() => { pick.t = 'Captain'; pick.a = 'Golden'; pick.n = 'Falcon'; pick.num = ''; renderOnline(); }")
            await grab('welcome')
            await pg.click('#olHave'); await grab('have')
            await pg.click('#olPairStart'); await pg.wait_for_timeout(700); await grab('pairwait'); await pg.click('#olBack')
            await pg.evaluate("() => showOnline('welcome')"); await pg.evaluate(f"() => {{ pick.t = ''; pick.a = '{who[0]}'; pick.n = '{who[1]}'; pick.num = '{who[2]}'; renderOnline(); }}")
            await pg.click('#olClaim'); await pg.wait_for_timeout(900); await grab('code')
            await pg.click('#olDone'); await grab('pilot')
            await pg.click('#olJoinB'); await grab('joinboard')
            await pg.evaluate("() => showOnline('pilot')"); await pg.click('#olShow'); await grab('showcode')
            await pg.evaluate("() => showOnline('pilot')"); await pg.click('#olLink'); await grab('linkdev')
            await pg.evaluate("() => showOnline('pilot')"); await pg.click('#olAdd'); await pg.evaluate("() => { pick.t = 'Captain'; pick.a = 'Golden'; pick.n = 'Falcon'; pick.num = ''; renderOnline(); }"); await grab('add')
            await pg.evaluate("() => showOnline('pilot')"); await pg.click('#olDel'); await grab('del')
            await pg.evaluate("() => { closeOnline(); }")
            texts['status'] = norm(await pg.inner_text('#olStatus'))
            texts['tips'] = norm('\n'.join(sorted(set(await pg.evaluate("() => [...document.querySelectorAll('[data-tip]')].filter(e => !e.closest('#olBody')).map(e => (e.id || e.textContent.trim().slice(0, 20)) + ' = ' + e.getAttribute('data-tip'))")))))
            await pg.click('#lbBtn'); await pg.wait_for_timeout(900)
            texts['leaderboard'] = norm(await pg.inner_text('#board'))
            await pg.evaluate("() => { $('board').hidden = true; $('privacy').hidden = false; }")
            texts['privacy'] = norm(await pg.inner_text('#privacy'))
            await ctx.close()
            ctx = await br.new_context(viewport=size); pg = await ctx.new_page()
            await pg.goto(url + '#admin'); await pg.wait_for_timeout(1500); await pg.evaluate("() => { loopOn = false; }")
            texts['admin'] = norm(await pg.inner_text('#admin'))
            await ctx.close()
            return texts, shots
        for size, tag in [({'width': 1280, 'height': 800}, 'desktop'), ({'width': 390, 'height': 844}, 'phone')]:
            t9, s9 = await capture(OLD, ('Rusty', 'Banjo', '31' if tag == 'desktop' else '41'), size)
            t10, s10 = await capture(NEW, ('Rusty', 'Banjo', '32' if tag == 'desktop' else '42'), size)
            for k in t9:
                nm = lambda s: re.sub(r'(?i)rusty banjo \d\d', 'NAME', s)
                a, b = nm(t9[k]), nm(t10.get(k, ''))
                if a == b: ck(f'{tag} text same: {k}', True)
                else:
                    al, bl = a.split('\n'), b.split('\n')
                    diff = [('v9: ' + x, 'v10: ' + y) for x, y in zip(al, bl) if x != y][:4] + ([('lines', len(al), len(bl))] if len(al) != len(bl) else [])
                    ck(f'{tag} text same: {k}', False, diff)
            for k in s9:
                if k not in s10: ck(f'{tag} screenshot exists in v10: {k}', False); continue
                i9, i10 = Image.open(io.BytesIO(s9[k])).convert('RGB'), Image.open(io.BytesIO(s10[k])).convert('RGB')
                if i9.size != i10.size:
                    ck(f'{tag} screenshot same size: {k}', False, (i9.size, i10.size)); i9.save(f'/tmp/up9_{tag}_{k}.png'); i10.save(f'/tmp/up10_{tag}_{k}.png'); continue
                dmap = ImageChops.difference(i9, i10).convert('L').point(lambda v: 255 if v > 40 else 0)
                pct = 100 * sum(1 for v in dmap.tobytes() if v) / (i9.size[0] * i9.size[1])
                if pct >= 1.0: i9.save(f'/tmp/up9_{tag}_{k}.png'); i10.save(f'/tmp/up10_{tag}_{k}.png')
                ck(f'{tag} screenshot matches: {k} ({pct:.2f}% pixels differ)', pct < 1.0)
        await br.close()
    return ck.summary('upgrade v9 -> v10')

if __name__ == '__main__':
    sys.exit(0 if asyncio.run(main()) else 1)
