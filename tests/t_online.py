"""Dust Devil MX v9 end-to-end online test against mockfb.js (run servers.sh first):
forced first-launch name pick, claim and recovery code, the Everyone board, a special board by
code, times posting to both (dd_ collections, keyboard and touch kept apart), the leaderboard
picker, challenge links with ghosts, recovery, pairing, a second rider on one device, leaving a
board, the offline queue, the minimum-version banner, a Sky Spangled pilot on the same web
address showing up in Dust Devil, deleting a pilot across BOTH games' collections, the moderator
self-test, and the rules' lookup limits."""
import asyncio, json, sys, urllib.request
from playwright.async_api import async_playwright
from common import Checks, browser, device, bad_logs, mock_dump, mock_stats, mock_reset, SITE

FAM = 'Dust Test Family 2026'
ck = Checks()

async def body(page): return await page.inner_text('#olBody')

async def claim(page, name):
    parts = name.split(' ')
    await page.evaluate(f"() => {{ const p = {json.dumps(parts)}; pick.t = ''; pick.num = ''; pick.a = p[0]; pick.n = p[1]; if (p[2]) pick.num = p[2]; renderOnline(); }}")
    await page.click('#olClaim'); await page.wait_for_timeout(900)

async def race(page, track='arena', sp='mega', veh=0):
    """A full race with the player on autopilot, then wait for the results screen's online line."""
    await page.evaluate(f"""() => {{ ['online', 'board', 'share'].forEach(id => $(id).hidden = true); showMenu();
      selectTrack(TRACKS.findIndex(t => t.id === '{track}')); setMode('race'); setSpeed('{sp}'); selectVehicle({veh}); startRace(); }}""")
    for _ in range(80):
        r = await page.evaluate("""() => { for (let i = 0; i < 900; i++) { if (state === 'countdown' || player.fin) {} else player.ai = true; update(1/30); if (state === 'results') break; } return { state, t: raceTime }; }""")
        if r['state'] == 'results': break
    await page.wait_for_timeout(1500)
    return r

async def rows(page, board, ctl='keys', trk='arena', sp='mega'):
    return await page.evaluate(f"async () => (await fetchBoard({json.dumps(board)}, ddTimesColl('{trk}', '{sp}', '{ctl}'))).map(r => r.n + '|' + r.pl)")

async def main():
    async with async_playwright() as p:
        br = await browser(p)
        mock_reset()
        # ---------- moderator: special board and minimum version ----------
        mctx, mod, mlogs = await device(br, url=SITE + '#admin')
        ck('admin opens without the name picker in the way', await mod.is_visible('#admin') and not await mod.is_visible('#online'))
        await mod.fill('#admEmail', 'mod@test.local'); await mod.fill('#admPass', 'wrong'); await mod.click('#admSign'); await mod.wait_for_timeout(300)
        ck('wrong moderator password refused', 'Error' in await mod.inner_text('#admOut'))
        await mod.fill('#admPass', 'modpass123'); await mod.click('#admSign'); await mod.wait_for_timeout(300)
        ck('moderator signs in', 'MODUID' in await mod.inner_text('#admOut'))
        await mod.fill('#admFam', FAM); await mod.click('#admUse'); await mod.wait_for_timeout(300)
        await mod.fill('#admName', 'Test Family'); await mod.click('#admCreate'); await mod.wait_for_timeout(300)
        ck('special board created', 'is ready' in await mod.inner_text('#admOut'))
        await mod.fill('#admMinV', '9'); await mod.click('#admMin'); await mod.wait_for_timeout(300)
        ck('minimum version written to config/ddmx (not Sky\'s config/app)', mock_dump().get('config/ddmx', {}).get('minVer', {}).get('int') == 9 and 'config/app' not in mock_dump())
        ck('moderator Times list offers the dd_ boards', (await mod.evaluate("() => [...$('admColl').options].map(o => o.value)"))[:1] == ['dd_pine_regular_keys'])

        # ---------- device A: first launch forces a name ----------
        actx, A, alogs = await device(br)
        ck('first launch shows the name picker', await A.is_visible('#online') and 'pick your rider name' in (await A.inner_text('#olTitle')).lower())
        ck('no Back/close before a name is picked', not await A.query_selector('#olClose'))
        await A.evaluate("() => { $('start').click(); }"); await A.wait_for_timeout(200)
        ck('Start race waits for a name', await A.evaluate("() => state") == 'menu')
        await A.keyboard.press('Escape'); await A.keyboard.press('Enter'); await A.wait_for_timeout(100)
        ck('Escape and Enter do not get past the picker', await A.is_visible('#online') and await A.evaluate("() => state") == 'menu')
        await A.select_option('#pkA', 'Golden'); await A.select_option('#pkN', 'Falcon'); await A.select_option('#pkT', 'Captain'); await A.select_option('#pkNum', '')
        ck('word pickers build the name', (await A.inner_text('#olPreview')).strip().lower() == 'captain golden falcon')
        await A.click('#olClaim'); await A.wait_for_timeout(900)
        codeA = (await A.inner_text('.olcode')).strip()
        ck('claim shows the recovery code', len(codeA.split('-')) == 5, codeA)
        d = mock_dump()
        ck('pilot stored at pilots/captain-golden-falcon', 'pilots/captain-golden-falcon' in d)
        ck('pilot is on the Everyone board automatically', 'boards/everyone/members/captain-golden-falcon' in d)
        ck('starter "Rider 1" records move to the new name', await A.evaluate("() => save.cur === 'Captain Golden Falcon' && !save.riders['Rider 1']"))
        ck('recovery code is not stored readable anywhere', codeA not in json.dumps(d))
        await A.click('#olDone'); await A.wait_for_timeout(400)
        ck('rider page lists the Everyone board', 'Everyone' in await body(A))
        await A.click('#olJoinB'); await A.fill('#olFam', 'not the code'); await A.click('#olJoin'); await A.wait_for_timeout(400)
        ck('wrong board code refused', 'No board uses that code' in await body(A))
        await A.fill('#olFam', FAM.lower().replace(' ', '-')); await A.click('#olJoin'); await A.wait_for_timeout(700)
        ck('special board joined (code case and dashes ignored)', 'You joined Test Family' in await body(A), await body(A))
        fam_id = await A.evaluate(f"() => boardIdOf({json.dumps(FAM)})")
        d = mock_dump()
        ck('membership on the special board', f'boards/{fam_id}/members/captain-golden-falcon' in d)
        ck('special board remembered privately on the pilot', d.get('pilots/captain-golden-falcon/priv/boards', {}).get('b') == [fam_id])
        ck('board code itself is not stored', 'DUSTTESTFAMILY' not in json.dumps(d).upper().replace(' ', ''))
        await A.click('#olClose'); await A.wait_for_timeout(200)
        st = await A.inner_text('#olStatus')
        ck('status line shows the rider and boards', 'Captain Golden Falcon' in st and '1 special board' in st, st)
        ck('Rename is hidden on the web version', not await A.is_visible('#riderRen'))
        await A.hover('#lbBtn'); await A.wait_for_timeout(700)
        tipT = await A.evaluate("() => { const t = document.querySelector('.tipbox'); return t && !t.hidden ? t.textContent : '' }")
        ck('hover tip appears on a menu button', 'best times' in tipT.lower(), tipT)

        # ---------- device B (phone): its own name; a taken name refused ----------
        bctx, B, blogs = await device(br, w=844, h=390, mobile=True)
        ck('phone starts in touch mode', await B.evaluate("() => save.ctl") == 'touch')
        await claim(B, 'Golden Falcon')
        ck('B claims its own name', 'recovery code' in await body(B), await body(B))
        x0, Bdup, _ = await device(br)
        await Bdup.evaluate("() => { pick.t = 'Captain'; pick.a = 'Golden'; pick.n = 'Falcon'; pick.num = ''; renderOnline(); }"); await Bdup.click('#olClaim'); await Bdup.wait_for_timeout(800)
        ck('a taken name is refused', 'already has that name' in await body(Bdup), await body(Bdup))
        await x0.close()

        # ---------- races post to every board the rider is on ----------
        await race(A, veh=0)
        ro = await A.inner_text('#rOnline')
        ck('A posts to Everyone + special board', 'on your 2 boards' in ro, ro)
        await race(B, veh=1)
        ck('B posts to the Touch board', 'Time saved to the Touch leaderboard' in await B.inner_text('#rOnline'), await B.inner_text('#rOnline'))
        ck('Everyone keyboard board shows A with the vehicle', 'Captain Golden Falcon|bike' in await rows(A, 'everyone'))
        ck('Everyone touch board shows B, not on the keyboard board', 'Golden Falcon|quad' in await rows(A, 'everyone', 'touch') and not any(r.startswith('Golden Falcon|') for r in await rows(A, 'everyone')))
        ck('special board shows A only', await rows(A, fam_id) == ['Captain Golden Falcon|bike'])
        d = mock_dump()
        ck('times live in dd_ collections only', any(k.startswith('boards/everyone/dd_arena_mega_keys/') for k in d) and not any('/t_' in k for k in d))
        await A.click('#change'); await A.click('#lbBtn'); await A.wait_for_timeout(700)
        opts = await A.evaluate("() => [...$('lbBoard').options].map(o => o.textContent)")
        ck('leaderboard picker lists Everyone and the special board', opts == ['Everyone', 'Test Family'], str(opts))
        ck('leaderboard opens on the track and speed just raced', await A.evaluate("() => $('lbMap').value + '/' + $('lbSp').value") == 'arena/mega')
        await A.select_option('#lbBoard', fam_id); await A.wait_for_timeout(600)
        ck('special board leaderboard renders', 'Captain Golden Falcon' in await A.inner_text('#lbBody'))
        await A.click('.lbtab[data-c="touch"]'); await A.wait_for_timeout(500)
        ck('touch tab on the special board is empty', 'No times yet' in await A.inner_text('#lbBody'))
        await A.click('#lbClose')

        # ---------- a challenge: B gets A's ghost from the link ----------
        await race(A, veh=5)
        await A.click('#chBtn'); await A.wait_for_timeout(1200)
        link = (await A.input_value('#shText')).split(' ')[-1]
        await A.click('#shClose'); await A.click('#change')
        cid = link.split('#ch=')[1].split('~')[0]
        ck('challenge link carries a 20-character id', len(cid) == 20, link)
        ck('challenge stored in chd/ (not Sky\'s ch/)', f'chd/{cid}' in mock_dump() and not any(k.startswith('ch/') for k in mock_dump()))
        local = link.replace('https://example.github.io/dust-devil-mx/', SITE)
        await B.goto('about:blank'); await B.goto(local); await B.wait_for_timeout(2000); await B.evaluate("() => { loopOn = false; }")
        ck('B (not on the special board) gets the ghost', await B.evaluate("() => !!(OL.ch && OL.ch.ghost && OL.ch.ghost.length > 600)"))
        ck('challenge banner shows name, time and vehicle', 'Captain Golden Falcon' in await B.inner_text('#chBanner') and 'Golden Bolt' in await B.inner_text('#chBanner'), await B.inner_text('#chBanner'))
        ck('the link is cleared from the address bar', '#ch=' not in B.url)
        await B.click('#chGo'); await B.wait_for_timeout(200)
        await B.evaluate("() => { for (let i = 0; i < 90 + 240; i++) update(1/30); draw(); }")   # countdown, then 8 s of racing
        gst = await B.evaluate("() => ({ veh: VEHICLES[vehIdx].id, trk: TRACKS[trackIdx].id, sp: save.speed, ghost: !!(ghost.mesh && ghost.mesh.visible), hud: $('chHud').textContent, onTrack: ghost.mesh ? nearest(ghost.mesh.position.x, ghost.mesh.position.z, 0, true).d < TW : false })")
        ck('accepting sets up the same race and shows the ghost', gst['veh'] == 'car' and gst['trk'] == 'arena' and gst['sp'] == 'mega' and gst['ghost'] and gst['onTrack'] and 'ghost on' in gst['hud'], str(gst))
        await B.evaluate("() => showMenu()")

        # ---------- device C recovers A's rider: the special board comes along ----------
        cctx, C, clogs = await device(br)
        await C.click('#olHave'); await C.fill('#olCode', codeA.lower()); await C.click('#olRecover'); await C.wait_for_timeout(1200)
        ck('C recovers A\'s rider (code case ignored)', 'Welcome back, Captain Golden Falcon' in await body(C), await body(C))
        ck('the special board followed the rider to C', await C.evaluate("() => myBoards().map(b => b.name).join(',')") == 'Everyone,Test Family')

        # ---------- device D pairs through A ----------
        dctx, D, dlogs = await device(br, w=390, h=844, mobile=True)
        await D.click('#olHave'); await D.click('#olPairStart'); await D.wait_for_timeout(800)
        pc = (await D.inner_text('.olcode')).strip()
        await A.evaluate("() => showOnline('pilot')"); await A.wait_for_timeout(400)
        await A.click('#olLink'); await A.fill('#olPairIn', pc); await A.click('#olApprove'); await A.wait_for_timeout(900)
        await D.wait_for_timeout(3500)
        ck('D paired to A\'s rider', 'Linked!' in await body(D), await body(D))
        ck('D also got the special board', await D.evaluate("() => myBoards().length") == 2)
        ck('A\'s rider now has 3 devices', mock_dump()['pilots/captain-golden-falcon']['n']['int'] == 3)

        # ---------- a second rider on device A (a brother) ----------
        await A.evaluate("() => showOnline('pilot')"); await A.wait_for_timeout(500)
        await A.click('#olAdd'); await A.wait_for_timeout(200)
        ck('add-rider screen can be closed', bool(await A.query_selector('#olClose')))
        await claim(A, 'Rusty Pickle 7')
        await A.click('#olDone'); await A.wait_for_timeout(300); await A.evaluate("() => { $('online').hidden = true; }")
        names = await A.evaluate("() => [...$('riderSel').options].map(o => o.value)")
        ck('menu rider list has both riders', names == ['Captain Golden Falcon', 'Rusty Pickle 7'], str(names))
        ck('the new rider is selected with fresh records', await A.evaluate("() => save.cur === 'Rusty Pickle 7' && curPilot().boards.length === 0 && R().bank === 0"))
        await race(A, track='gulch', sp='mega', veh=2)
        ck('the brother\'s time posts under his own name', 'Rusty Pickle 7|buggy' in await rows(A, 'everyone', 'keys', 'gulch', 'mega'))
        await A.click('#change')
        await A.select_option('#riderSel', 'Captain Golden Falcon'); await A.wait_for_timeout(200)
        ck('switching back picks the first rider', await A.evaluate("() => curPilot().name") == 'Captain Golden Falcon')

        # ---------- offline queue ----------
        await actx.set_offline(True)
        await race(A, veh=3)
        ck('offline: the time waits to post', 'offline' in (await A.inner_text('#rOnline')).lower() and await A.evaluate("() => ol.queue.length") == 1, await A.inner_text('#rOnline'))
        await actx.set_offline(False)
        await A.evaluate("() => { dispatchEvent(new Event('online')); }"); await A.wait_for_timeout(1500)
        ck('back online: the queued time posts', await A.evaluate("() => ol.queue.length") == 0)

        # ---------- leaving the special board removes A's times there ----------
        await A.evaluate("() => showOnline('pilot')"); await A.wait_for_timeout(600)
        await A.click(f'button[data-leave="{fam_id}"]'); await A.wait_for_timeout(2500)
        ck('left the special board', 'You left that board' in await body(A))
        d = mock_dump()
        ck('A\'s entries on the special board are gone', not [k for k in d if k.startswith(f'boards/{fam_id}/') and 'captain-golden-falcon' in k])
        ck('A\'s Everyone entries stay', 'boards/everyone/members/captain-golden-falcon' in d)

        # ---------- minimum-version banner ----------
        await mod.fill('#admMinV', '99'); await mod.click('#admMin'); await mod.wait_for_timeout(300)
        x1, Old, _ = await device(br)
        await Old.wait_for_timeout(500)
        ck('a version below minVer sees the Refresh banner', await Old.is_visible('#updBanner') or await Old.evaluate("() => !$('updBanner').hidden"))
        await x1.close()
        await mod.fill('#admMinV', '9'); await mod.click('#admMin'); await mod.wait_for_timeout(300)

        # ---------- a Sky Spangled pilot on the same web address shows up in Dust Devil ----------
        ectx, E, elogs = await device(br)
        sky = await E.evaluate("""async () => {
          // play the part of Sky Spangled v14 on this browser: its own sign-in, a pilot claimed there, a Sky time and a Sky challenge
          const S = await signUpAnon(), nm = 'Swift Narwhal 42', pid = pilotId(nm), code = genCode(), h = keyHashOf(code), gid = randId(16), d = today();
          await fsCommit(S, [wCreate(P.pilot(pid), { name: nm, gid, n: 1, lu: S.uid, created: d, seen: d }), wCreate(P.link(pid, S.uid), { k: h, g: gid, d, dv: 'computer' }),
            wCreate(P.key(h), { p: pid, g: gid }), wSet(P.priv(pid), { h })]);
          await fsCommit(S, [wCreate(P.member('everyone', pid), { n: nm, g: gid, d })]);
          await fsCommit(S, [wCreate(P.time('everyone', 't_canyon_regular_keys', pid), { n: nm, g: gid, t: 100000, pen: 0, pl: 'racer', d, v: 14 })]);
          const chId = randId(20);
          await fsCommit(S, [wCreate('ch/' + chId, { by: pid, n: nm, map: 'canyon', sp: 'regular', pl: 'racer', ctl: 'keys', t: 100000, pen: 0, g: '1:', d, v: 14 })]);
          localStorage.setItem('skyspangled.online.v1', JSON.stringify({ v: 2, auth: { uid: S.uid, refresh: S.refresh }, pilots: [{ id: pid, name: nm, gid, code, h, boards: [] }], queue: [], myCh: [chId] }));
          localStorage.removeItem('dustdevilmx.online.v1');
          return { pid, chId, sky: localStorage.getItem('skyspangled.online.v1') }; }""")
        await E.reload(); await E.wait_for_timeout(1800); await E.evaluate("() => { loopOn = false; }")
        ck('Sky Spangled\'s pilot is ready in Dust Devil with no code', await E.evaluate("() => hasPilot() && curPilot().name === 'Swift Narwhal 42' && $('online').hidden"))
        await race(E, veh=0)
        ck('it posts Dust Devil times as the same pilot', 'Swift Narwhal 42|bike' in await rows(E, 'everyone'))
        ck('Sky Spangled\'s own save is never written', await E.evaluate("() => localStorage.getItem('skyspangled.online.v1')") == sky['sky'])
        await E.evaluate("() => showOnline('pilot')"); await E.wait_for_timeout(500)
        await E.click('#olDel'); await E.click('#olDelYes'); await E.wait_for_timeout(4000)
        d = mock_dump()
        left = [k for k in d if sky['pid'] in k or k == 'ch/' + sky['chId']]
        ck('deleting in Dust Devil wipes the pilot in BOTH games (t_ and dd_ times, ch/ challenge)', not left, str(left))

        # ---------- moderator: self-test on the special board, rider list ----------
        await mod.click('#admUse'); await mod.wait_for_timeout(300)
        await mod.click('#admTest'); await mod.wait_for_timeout(8000)
        st = await mod.inner_text('#admOut')
        ck('security self-test all pass', 'All security checks passed' in st, st)
        print('   self-test checks:', st.count('PASS'))
        await mod.click('#admPub'); await mod.click('#admPilots'); await mod.wait_for_timeout(700)
        mo = await mod.inner_text('#admOut')
        ck('moderator lists all riders on Everyone', all(n in mo for n in ['Captain Golden Falcon', 'Golden Falcon', 'Rusty Pickle 7']), mo[:300])

        # ---------- delete A's rider everywhere (it has Sky Spangled times too) ----------
        await A.evaluate("""async () => { const s = await anonSession(), me = curPilot();
          await fsCommit(s, [wCreate(P.time('everyone', 't_lake_mega_touch', me.id), { n: me.name, g: me.gid, t: 60000, pen: 0, pl: 'racer', d: today(), v: 14 })]); }""")
        await A.evaluate("() => showOnline('pilot')"); await A.wait_for_timeout(500)
        await A.click('#olDel'); await A.click('#olDelYes'); await A.wait_for_timeout(5000)
        d = mock_dump()
        left = [k for k in d if 'captain-golden-falcon' in k]
        ck('deleted rider leaves nothing behind in either game', not left, str(left))
        ck('device A still has its brother\'s rider', await A.evaluate("() => (ol.pilots || []).map(p => p.name).join()") == 'Rusty Pickle 7')
        await C.evaluate("() => checkPilots()"); await C.wait_for_timeout(500)
        ck('C sees the rider is gone', await C.evaluate("() => !!(ol.pilots[0] && ol.pilots[0].lost)"))
        s = mock_stats()
        ck('rules lookups within limits (op <= 10, batch <= 20)', s['lookupsMaxOp'] <= 10 and s['lookupsMaxBatch'] <= 20, f"op {s['lookupsMaxOp']} batch {s['lookupsMaxBatch']}")
        print('   lookups: op', s['lookupsMaxOp'], 'batch', s['lookupsMaxBatch'], '| denied by the mock:', len(s['denied']))
        for nm, lg in [('mod', mlogs), ('A', alogs), ('B', blogs), ('C', clogs), ('D', dlogs), ('E', elogs)]:
            ck('no page errors or outside requests on ' + nm, not bad_logs(lg), str(bad_logs(lg)[:5]))
        await br.close()
    return ck.summary('online')

if __name__ == '__main__':
    sys.exit(0 if asyncio.run(main()) else 1)
